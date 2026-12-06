import { analyzeTrack, haversine, maskSegments, matchPlace, presenceGaps } from "../src/lib/geo";
import { exifLocalToIso } from "../src/lib/exif";
import { moderateText } from "../src/lib/moderate";

function assert(cond: unknown, message: string) {
  if (!cond) throw new Error(message);
}

const yushan = { lat: 23.46999, lng: 120.95726 };
const near = { lat: 23.4704, lng: 120.9574 };
assert(haversine(yushan, near) < 80, "玉山附近兩點應小於 80 公尺");
assert(haversine(yushan, { lat: 24.3834, lng: 121.2318 }) > 100_000, "玉山到雪山應超過 100 公里");

const places = [
  { id: "yushan", name: "玉山主峰", aliases: ["玉山"], lat: yushan.lat, lng: yushan.lng },
  { id: "north", name: "玉山北峰", aliases: [] as string[], lat: 23.4874, lng: 120.9597 },
];
assert(matchPlace("今天登上玉山北峰", places)?.id === "north", "較長的山名應先被比對到");
assert(matchPlace("去玉山看日出", places)?.id === "yushan", "玉山應比對到主峰");
assert(moderateText("", 0).ok === false, "空白貼文不應通過");
assert(moderateText("山脊上的風", 0).ok === true, "正常句子應通過");
assert(exifLocalToIso("2024:03:02 08:15:00") === "2024-03-02T00:15:00.000Z", "EXIF 時間以臺北時間解讀");

const start = Date.parse("2024-03-02T00:00:00.000Z");
const points = Array.from({ length: 12 }, (_, index) => ({
  lat: yushan.lat + index * 0.0002,
  lng: yushan.lng,
  ele: 3000 + index * 8,
  ts: new Date(start + index * 60_000).toISOString(),
  mock: false,
}));
const report = analyzeTrack(points, start + 20 * 60_000);
assert(report.clean, "正常步行軌跡應為乾淨紀錄");
assert(report.distanceM > 150, "軌跡應累積距離");
assert(presenceGaps(report, 40).length === 0, "靠近山頭且走夠久應可驗證");
const spoof = analyzeTrack(
  points.map((point, index) => (index === 5 ? { ...point, mock: true } : point)),
  start + 20 * 60_000,
);
assert(!spoof.clean && spoof.reasons.some((reason) => reason.includes("模擬")), "模擬定位應被拒絕");

const fast = points.map((point, index) =>
  index === 0 ? point : { ...point, lat: point.lat + 0.05, ts: new Date(start + index * 1000).toISOString() },
);
assert(analyzeTrack(fast, start + 60_000).reasons.some((reason) => reason.includes("速度")), "不合理速度應被拒絕");

const masked = maskSegments(
  [
    { lat: 25.0, lng: 121.5 },
    { lat: 25.0001, lng: 121.5 },
    { lat: 25.02, lng: 121.5 },
  ],
  { lat: 25.0, lng: 121.5 },
  500,
);
assert(masked.length === 1 && masked[0].length === 1, "住家半徑內的點應被拿掉");

console.log("self-check ok");
