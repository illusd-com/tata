import { Frame } from "@/components/frame";

export default function TermsPage() {
  return (
    <Frame nav={false}>
      <article className="glass pad stack">
        <p className="kicker">條款</p>
        <h2>使用踏踏</h2>
        <p>踏踏是給爬山的人留下自己的路線，並在真的去過的時候才標成實地。請不要用模擬定位或改過的時間假裝你在現場。</p>
        <p>你發布的文字與照片要是你願意被追蹤者看到的內容。不接受影片。洗版、大量連結、騷擾或明顯不實的位置可以被檢舉，管理員看得到檢舉內容。</p>
        <p>「單純發布風景」表示你選擇不做實地驗證。那則貼文會標成風景，不代表你去過那個地方。</p>
        <p>揪團是邀約，不是即時定位。請自己判斷要不要跟不認識的人同行。</p>
        <p>地圖使用 OpenStreetMap 與 OpenFreeMap，山岳座標來自頁面上標示的公開來源。那些座標是一個點，不是整座園區。</p>
        <p>服務依現況提供。刪除帳號後，內容不會再被其他登入者看到。</p>
      </article>
    </Frame>
  );
}
