/** Minimal JPEG EXIF reader. Used on device before the canvas re-encode strips metadata. */

export type ExifMeta = { lat: number | null; lng: number | null; takenAt: string | null };

const empty: ExifMeta = { lat: null, lng: null, takenAt: null };

export function exifLocalToIso(value: string): string | null {
  const match = value.match(/^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/);
  if (!match) return null;
  const iso = `${match[1]}-${match[2]}-${match[3]}T${match[4]}:${match[5]}:${match[6]}+08:00`;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString();
}

export function readExif(buffer: ArrayBuffer): ExifMeta {
  try {
    return readExifUnsafe(buffer);
  } catch {
    return empty;
  }
}

function readExifUnsafe(buffer: ArrayBuffer): ExifMeta {
  const bytes = new Uint8Array(buffer);
  if (bytes.length < 12 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return empty;
  let offset = 2;
  let app1 = -1;
  while (offset + 4 < bytes.length) {
    if (bytes[offset] !== 0xff) break;
    const marker = bytes[offset + 1];
    if (marker === 0xda || marker === 0xd9) break;
    const size = (bytes[offset + 2] << 8) | bytes[offset + 3];
    if (size < 2) break;
    if (marker === 0xe1) {
      app1 = offset + 4;
      break;
    }
    offset += 2 + size;
  }
  if (app1 < 0) return empty;
  const view = new DataView(buffer);
  if (view.byteLength < app1 + 8) return empty;
  if (view.getUint32(app1) !== 0x45786966) return empty;
  const tiff = app1 + 6;
  const endian = view.getUint16(tiff);
  const le = endian === 0x4949;
  if (!le && endian !== 0x4d4d) return empty;
  const u16 = (o: number) => view.getUint16(tiff + o, le);
  const u32 = (o: number) => view.getUint32(tiff + o, le);
  if (u16(2) !== 0x002a) return empty;
  const ifd0 = u32(4);
  let gpsIfd = -1;
  let exifIfd = -1;
  for (const entry of ifdEntries(u16, u32, ifd0)) {
    if (entry.tag === 0x8825) gpsIfd = u32(entry.at + 8);
    if (entry.tag === 0x8769) exifIfd = u32(entry.at + 8);
  }
  let lat: number | null = null;
  let lng: number | null = null;
  if (gpsIfd > 0) {
    const gps = parseGps(u16, u32, view, tiff, gpsIfd);
    lat = gps.lat;
    lng = gps.lng;
  }
  let takenAt: string | null = null;
  if (exifIfd > 0) {
    for (const entry of ifdEntries(u16, u32, exifIfd)) {
      if (entry.tag === 0x9003 || entry.tag === 0x0132) {
        const text = readAscii(u16, u32, view, tiff, entry);
        const iso = exifLocalToIso(text);
        if (iso) takenAt = iso;
      }
    }
  }
  return { lat, lng, takenAt };
}

type Entry = { tag: number; type: number; count: number; at: number };

function ifdEntries(u16: (o: number) => number, u32: (o: number) => number, ifd: number): Entry[] {
  if (ifd <= 0) return [];
  const count = u16(ifd);
  const entries: Entry[] = [];
  for (let i = 0; i < count; i++) {
    const at = ifd + 2 + i * 12;
    entries.push({ tag: u16(at), type: u16(at + 2), count: u32(at + 4), at });
  }
  return entries;
}

function dataOffset(entry: Entry, u32: (o: number) => number): number {
  const unit: Record<number, number> = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1 };
  const bytes = (unit[entry.type] ?? 1) * entry.count;
  if (bytes <= 4) return entry.at + 8;
  return u32(entry.at + 8);
}

function readAscii(
  u16: (o: number) => number,
  u32: (o: number) => number,
  view: DataView,
  tiff: number,
  entry: Entry,
): string {
  const offset = dataOffset(entry, u32);
  const chars: number[] = [];
  for (let i = 0; i < entry.count; i++) {
    const c = view.getUint8(tiff + offset + i);
    if (c === 0) break;
    chars.push(c);
  }
  return String.fromCharCode(...chars);
}

function rational(u32: (o: number) => number, offset: number): number {
  const n = u32(offset);
  const d = u32(offset + 4);
  return d === 0 ? 0 : n / d;
}

function parseGps(
  u16: (o: number) => number,
  u32: (o: number) => number,
  view: DataView,
  tiff: number,
  ifd: number,
): { lat: number | null; lng: number | null } {
  let latRef = "N";
  let lngRef = "E";
  let lat: number | null = null;
  let lng: number | null = null;
  for (const entry of ifdEntries(u16, u32, ifd)) {
    if (entry.tag === 1) latRef = readAscii(u16, u32, view, tiff, entry) || "N";
    if (entry.tag === 3) lngRef = readAscii(u16, u32, view, tiff, entry) || "E";
    if ((entry.tag === 2 || entry.tag === 4) && entry.count >= 3) {
      const off = dataOffset(entry, u32);
      const deg = rational(u32, off);
      const min = rational(u32, off + 8);
      const sec = rational(u32, off + 16);
      const value = deg + min / 60 + sec / 3600;
      if (entry.tag === 2) lat = value;
      else lng = value;
    }
  }
  if (lat != null && /s/i.test(latRef)) lat = -lat;
  if (lng != null && /w/i.test(lngRef)) lng = -lng;
  if (lat != null && (lat < -90 || lat > 90)) lat = null;
  if (lng != null && (lng < -180 || lng > 180)) lng = null;
  return { lat, lng };
}
