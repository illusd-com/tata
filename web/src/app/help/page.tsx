import { Frame } from "@/components/frame";

export default function Page() {
  return (
    <Frame>
      <article className="glass pad stack">
        <p className="kicker">說明</p>
        <h2>踏踏怎麼判斷你真的去過</h2>
        <p>發文時，踏踏會從文字或照片裡的拍攝位置找出地點，再看你自己的紀錄有沒有在大約 500 公尺內經過。紀錄要夠長，而且不能有模擬定位、不合理的速度或被改過的時間。</p>
        <p>如果還不能標成實地，可以勾「單純發布風景」。那則貼文只做基本內容檢查，會標成風景，不代表你去過那裡。</p>
        <p>紀錄預設只有你看得到。分享給朋友的連結會拿掉住家半徑裡的點。住家位置不會出現在別人的畫面上。</p>
        <p>排行榜只算通過檢查的紀錄。速度太快、模擬定位，或步數和距離對不上，就不會進榜。朋友榜只含互相追蹤的人。</p>
        <p>要看動態、山岳和自己的路線，都要先用 Google 登入。</p>
      </article>
    </Frame>
  );
}
