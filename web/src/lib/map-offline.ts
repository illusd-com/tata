const TILE_CACHE = "tata-tiles";
const STYLE = "https://tiles.openfreemap.org/styles/liberty";

function tileXY(lng: number, lat: number, zoom: number) {
  const n = 2 ** zoom;
  const x = Math.floor(((lng + 180) / 360) * n);
  const rad = (lat * Math.PI) / 180;
  const y = Math.floor(((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n);
  return { x, y };
}

/** Download OpenFreeMap tiles around a point so that area can open without a network. */
export async function cacheMapArea(lat: number, lng: number, onProgress?: (done: number, total: number) => void) {
  const cache = await caches.open(TILE_CACHE);
  const styleRes = await fetch(STYLE);
  if (styleRes.ok) await cache.put(STYLE, styleRes.clone());
  const style = (await styleRes.json()) as { sources?: { openmaptiles?: { url?: string } }; sprite?: string };
  const planet = style.sources?.openmaptiles?.url;
  if (!planet) throw new Error("地圖樣式沒有圖磚來源。");
  const tilejsonRes = await fetch(planet);
  if (tilejsonRes.ok) await cache.put(planet, tilejsonRes.clone());
  const tilejson = (await tilejsonRes.json()) as { tiles?: string[] };
  const template = tilejson.tiles?.[0];
  if (!template) throw new Error("找不到圖磚網址。");
  const urls = [
    STYLE,
    planet,
    `${style.sprite || "https://tiles.openfreemap.org/sprites/ofm_f384/ofm"}.json`,
    `${style.sprite || "https://tiles.openfreemap.org/sprites/ofm_f384/ofm"}.png`,
  ];
  const span = 0.045;
  for (const zoom of [12, 13, 14]) {
    const nw = tileXY(lng - span, lat + span, zoom);
    const se = tileXY(lng + span, lat - span, zoom);
    for (let x = Math.min(nw.x, se.x); x <= Math.max(nw.x, se.x); x++) {
      for (let y = Math.min(nw.y, se.y); y <= Math.max(nw.y, se.y); y++) {
        urls.push(template.replace("{z}", String(zoom)).replace("{x}", String(x)).replace("{y}", String(y)));
      }
    }
  }
  const limited = urls.slice(0, 180);
  let done = 0;
  for (const url of limited) {
    try {
      const hit = await cache.match(url);
      if (!hit) {
        const res = await fetch(url);
        if (res.ok) await cache.put(url, res);
      }
    } catch {
      /* a missing tile should not abort the rest */
    }
    done += 1;
    onProgress?.(done, limited.length);
  }
  return limited.length;
}
