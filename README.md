# 踏踏 TaTa

最真實的爬山紀錄。Splinklez 做的 Android 原生 App 與 Next.js PWA，功能對齊，介面是繁體中文（臺灣）。

`web` 是網站，也是兩邊共用的 API。`android` 是 Kotlin + Jetpack Compose，沒有 WebView。

## 功能

兩邊都有：

- 爬山紀錄：暫停與繼續、距離、爬升、時間、步數、GPS 軌跡、MapLibre 地圖。Android 用計步感測器；網站用裝置動作感測，沒有的話以距離估算。
- 紀錄預設私人。可以產生分享連結給信任的朋友；住家半徑內的點會被拿掉。
- 山岳與景點資料庫，每筆都有可引用的來源。
- 動態（追蹤 / 為你）、文字與最多 10 張照片、喜歡、串接回覆、轉發、個人頁、追蹤、搜尋、通知、封鎖、檢舉。
- 發文時的「實地」驗證：從文字或照片座標對上地點，並要求自己的紀錄在約 500 公尺內經過。Android 會標模擬定位；兩邊都會擋不合理的速度與時間。沒過可以勾「單純發布風景」，只做基本內容檢查並標成風景。
- 互相追蹤即朋友。依山域找山友，不提供即時精確位置。揪團貼文。
- 管理員公告（釘選、已讀）、成就、設定、隱私與條款、刪除帳號。
- 網站可安裝。服務工作程式會留下離線殼，並可離線看已同步的紀錄。

照片只在裝置上讀完 GPS 與時間後壓縮、去掉 EXIF，再上傳。不接受影片。

## 環境變數（網站）

在 Vercel 把 Root Directory 設成 `web`。這些變數只放在伺服器，不要加 `NEXT_PUBLIC_`。

| 變數 | 用途 |
| --- | --- |
| `TURSO_DATABASE_URL` | Turso / libSQL 連線網址 |
| `TURSO_AUTH_TOKEN` | Turso 權杖 |
| `GOOGLE_CLIENT_ID` | Google OAuth 用戶端 ID。Android 也拿這組當 server client ID |
| `GOOGLE_CLIENT_SECRET` | Google OAuth 密鑰 |
| `AUTH_SECRET` | 簽署登入 state。`openssl rand -base64 32` |
| `BLOB_READ_WRITE_TOKEN` | Vercel Blob，只存照片 |
| `ADMIN_EMAILS` | 逗號分隔的管理員信箱 |
| `AI_LANDMARK_URL` | 選用。不設就關閉地標猜測 |
| `AI_LANDMARK_TOKEN` | 選用。呼叫上面那個端點的 Bearer |

Google 重新導向網址要允許：

- `https://tata.huhm.cc/api/auth/callback/google`
- 你的 `*.vercel.app` 主機上的同一個路徑
- 本機 `http://localhost:3000/api/auth/callback/google`

範本在 `web/.env.example`。

## Gradle 屬性（Android）

寫在 `android/gradle.properties`，或本機覆寫。不是密鑰。

| 屬性 | 用途 |
| --- | --- |
| `GOOGLE_WEB_CLIENT_ID` | 網頁用戶端 ID，給 Credential Manager 的 server client id。空白時登入頁會說明怎麼填 |
| `API_BASE_URL` | API 位址，預設 `https://tata.huhm.cc` |

發行 workflow 會把 repo variable `TATA_GOOGLE_WEB_CLIENT_ID` 傳成 Gradle 屬性 `-PGOOGLE_WEB_CLIENT_ID`。這是公開的網頁用戶端 ID，不是密鑰。

簽章用 GitHub Actions secrets，不要寫進專案：`TATA_KEYSTORE_B64`、`TATA_KEYSTORE_PASSWORD`、`TATA_KEY_ALIAS`、`TATA_KEY_PASSWORD`。沒有 secrets 時 workflow 改編 debug APK。

`applicationId` 是 `cc.huhm.tata`，`minSdk` 26。ABI 是 `arm64-v8a`、`armeabi-v7a`、`x86_64`，原生函式庫壓縮進 APK。

手動發佈：Actions 裡對 Android workflow 選 `workflow_dispatch`，`release` 設為 true。有簽章時會建立 GitHub Release，檔名 `tata-vX.Y.Z.apk`。

## 本機

```bash
cd web
cp .env.example .env.local
npm install
npm run db:migrate
npm run dev
```

`npm run db:migrate` 會建立 schema，並寫入 `web/data/places.json`。要追加地點：

```bash
npm run db:seed -- ./data/extra-places.json
```

每筆都要有 `sourceTitle`、`sourceUrl`，座標要在臺灣範圍。內建名單的海拔與座標來自維基百科；加里山、大屯山、觀音山（新北）的座標來自 OpenStreetMap，海拔仍引自維基百科。

```bash
cd android
# 在 gradle.properties 填 GOOGLE_WEB_CLIENT_ID 與 API_BASE_URL
./gradlew :app:assembleDebug
```

`npm run check` 會跑軌跡、住家遮罩、山名比對與基本內容檢查的純函式測試，不需要資料庫。

## 設計

霧藍 `#A5BDC9`、沙色 `#E6D5BB`、土褐 `#6E6258`、紙白 `#FAF6EB`。玻璃卡片的模糊、透明度、圓角與上緣高光在網站的 CSS 變數與 Android 的 `Theme.kt` 用同一組數字。Android 用 Haze；不支援模糊的裝置改用半透明底。

## 還沒做

- 推播（FCM / Web Push）。App 內通知有。
- 地標 AI 沒有內建模型，只留 `AI_LANDMARK_URL`，預設關閉。
- 分享頁每 15 秒重抓，不是即時 websocket。
- 檢舉有送出與管理員列表，沒有封鎖帳號的後台流程。
- 網站讀不到 Android 那種模擬定位旗標，仍會檢查速度與時間。
- 沒有 iOS。影片刻意不做。
