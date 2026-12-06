import { readFileSync, existsSync } from "fs";
import { ensureReady, seedPlaceList } from "../src/server/db";

function loadEnv() {
  for (const file of [".env.local", ".env"]) {
    if (!existsSync(file)) continue;
    for (const line of readFileSync(file, "utf8").split("\n")) {
      const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (!match || process.env[match[1]]) continue;
      let value = match[2];
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
        value = value.slice(1, -1);
      }
      process.env[match[1]] = value;
    }
  }
}

loadEnv();

const extraPath = process.argv[2];

ensureReady()
  .then(async () => {
    if (!extraPath) {
      console.log("內建地點已在 migrate 時寫入。要追加，請傳 JSON 檔路徑。");
      console.log("格式與 web/data/places.json 相同，每筆都要有 sourceTitle 與 sourceUrl，座標需在臺灣範圍。");
      return;
    }
    const list = JSON.parse(readFileSync(extraPath, "utf8"));
    if (!Array.isArray(list)) throw new Error("JSON 必須是陣列");
    await seedPlaceList(list);
    console.log(`已寫入 ${list.length} 筆地點。`);
  })
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
