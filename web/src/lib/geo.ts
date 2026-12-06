export type TrackPoint = {
  lat: number;
  lng: number;
  ele?: number | null;
  ts?: string | null;
  accuracy?: number | null;
  mock?: boolean | number | null;
};

export type TrackReport = {
  distanceM: number;
  elevationGainM: number;
  durationMs: number;
  pointCount: number;
  clean: boolean;
  reasons: string[];
};

const EARTH = 6371000;

export function haversine(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const p = Math.PI / 180;
  const dLat = (b.lat - a.lat) * p;
  const dLng = (b.lng - a.lng) * p;
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * p) * Math.cos(b.lat * p) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH * Math.asin(Math.min(1, Math.sqrt(s)));
}

export function isMock(point: TrackPoint): boolean {
  return point.mock === true || point.mock === 1;
}

export function sortTrack(points: TrackPoint[]): TrackPoint[] {
  return [...points].sort((a, b) => {
    const ta = a.ts ? Date.parse(a.ts) : 0;
    const tb = b.ts ? Date.parse(b.ts) : 0;
    return ta - tb;
  });
}

export function analyzeTrack(points: TrackPoint[], now = Date.now()): TrackReport {
  const sorted = sortTrack(points.filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng)));
  const reasons: string[] = [];
  let distanceM = 0;
  let elevationGainM = 0;
  let durationMs = 0;

  if (sorted.some(isMock)) {
    reasons.push("軌跡含有模擬定位，不能當作實地證明。");
  }

  let missingTime = false;
  for (let i = 0; i < sorted.length; i++) {
    const t = sorted[i].ts ? Date.parse(sorted[i].ts as string) : NaN;
    if (!sorted[i].ts || Number.isNaN(t)) {
      missingTime = true;
      continue;
    }
    if (t > now + 2 * 60 * 1000) {
      reasons.push("軌跡時間超前，像是時鐘或定位被改過。");
      break;
    }
  }
  if (missingTime) reasons.push("有定位點缺少時間。");

  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1];
    const cur = sorted[i];
    const dist = haversine(prev, cur);
    const t0 = prev.ts ? Date.parse(prev.ts) : NaN;
    const t1 = cur.ts ? Date.parse(cur.ts) : NaN;
    if (Number.isNaN(t0) || Number.isNaN(t1)) continue;
    const dt = (t1 - t0) / 1000;
    if (dt < -1) {
      reasons.push("軌跡時間倒退。");
      break;
    }
    if (dist > 40 && dt >= 0 && (dt === 0 || dist / dt > 12)) {
      reasons.push("軌跡出現不合理的速度。");
      break;
    }
    if (dist >= 3 && dt > 0 && dist / dt <= 15) distanceM += dist;
    const ele0 = prev.ele;
    const ele1 = cur.ele;
    if (
      ele0 != null &&
      ele1 != null &&
      Number.isFinite(ele0) &&
      Number.isFinite(ele1) &&
      dt > 0 &&
      dt < 180 &&
      dist < 80
    ) {
      const de = ele1 - ele0;
      if (de >= 2 && de <= 40) elevationGainM += de;
    }
  }

  const first = sorted.find((p) => p.ts && !Number.isNaN(Date.parse(p.ts)));
  const last = [...sorted].reverse().find((p) => p.ts && !Number.isNaN(Date.parse(p.ts)));
  if (first?.ts && last?.ts) durationMs = Math.max(0, Date.parse(last.ts) - Date.parse(first.ts));

  const unique = [...new Set(reasons)];
  return {
    distanceM,
    elevationGainM,
    durationMs,
    pointCount: sorted.length,
    clean: unique.length === 0 && sorted.length >= 2,
    reasons: unique,
  };
}

export function closestDistance(points: TrackPoint[], lat: number, lng: number): number {
  let best = Infinity;
  for (const p of points) {
    const d = haversine(p, { lat, lng });
    if (d < best) best = d;
  }
  return best;
}

export type PlaceLike = {
  id: string;
  name: string;
  aliases?: string[];
  lat: number;
  lng: number;
};

export function matchPlace<T extends PlaceLike>(text: string, places: T[]): T | null {
  const hay = text.replace(/\s+/g, "").toLowerCase();
  if (!hay) return null;
  let best: { place: T; length: number } | null = null;
  for (const place of places) {
    const names = [place.name, ...(place.aliases ?? [])].filter((name) => name && name.trim().length >= 2);
    for (const name of names) {
      const needle = name.replace(/\s+/g, "").toLowerCase();
      if (needle.length < 2 || !hay.includes(needle)) continue;
      if (!best || needle.length > best.length) best = { place, length: needle.length };
    }
  }
  return best?.place ?? null;
}

export function nearestPlace<T extends PlaceLike>(lat: number, lng: number, places: T[], maxM: number): T | null {
  let best: T | null = null;
  let bestD = maxM;
  for (const place of places) {
    const d = haversine(place, { lat, lng });
    if (d <= bestD) {
      best = place;
      bestD = d;
    }
  }
  return best;
}

export function maskSegments<T extends { lat: number; lng: number }>(
  points: T[],
  home: { lat: number; lng: number } | null,
  radiusM: number,
): T[][] {
  if (!home || radiusM <= 0) return points.length ? [points] : [];
  const segments: T[][] = [];
  let current: T[] = [];
  for (const point of points) {
    if (haversine(point, home) < radiusM) {
      if (current.length) segments.push(current);
      current = [];
    } else {
      current.push(point);
    }
  }
  if (current.length) segments.push(current);
  return segments;
}

/** Extra checks before a track can prove someone stood at a place. */
export function presenceGaps(report: TrackReport, closestM: number): string[] {
  const reasons: string[] = [...report.reasons];
  if (report.pointCount < 8) reasons.push("紀錄點太少，還不足以確認你在現場。");
  if (report.durationMs < 3 * 60 * 1000) reasons.push("紀錄時間太短，還不足以確認你在現場。");
  if (!Number.isFinite(closestM) || closestM > 500) {
    reasons.push("你的紀錄沒有經過這個地點 500 公尺內。");
  }
  const longStay = report.durationMs >= 8 * 60 * 1000 && closestM <= 100;
  if (report.distanceM < 200 && !longStay) {
    reasons.push("移動距離太短。若你在山頂停留，紀錄需要更長一點。");
  }
  return [...new Set(reasons)];
}

export function photoTimeFits(takenAt: string | null, startedAt: string, endedAt: string | null): boolean {
  if (!takenAt) return true;
  const t = Date.parse(takenAt);
  const start = Date.parse(startedAt);
  if (Number.isNaN(t) || Number.isNaN(start)) return false;
  const end = endedAt ? Date.parse(endedAt) : Date.now();
  const pad = 18 * 60 * 60 * 1000;
  return t >= start - pad && t <= end + pad;
}
