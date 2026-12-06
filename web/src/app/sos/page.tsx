import { Frame } from "@/components/frame";

export default function Page() {
  return (
    <Frame>
      <article className="glass pad stack">
        <p className="kicker">安全</p>
        <h2>需要幫忙的時候</h2>
        <p>緊急報案打 <a href="tel:112">112</a>。救護打 <a href="tel:119">119</a>。手機沒有訊號時，先移到開闊處再試。</p>
        <p>把進行中的紀錄分享給信任的朋友。連結會更新路線，住家附近的點不會露出去。</p>
        <p>出發前看一下天氣，把外套和頭燈留在背包裡。天黑、起霧或打雷就下山。</p>
      </article>
    </Frame>
  );
}
