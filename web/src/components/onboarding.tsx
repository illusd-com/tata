"use client";

import { useState } from "react";

const STEPS = [
  {
    kicker: "踏踏",
    title: "用腳步證明",
    body: "踏踏只把你自己錄下來的路線當成去過的證據。動態、山岳和紀錄都要先用 Google 登入。",
  },
  {
    kicker: "實地",
    title: "走過才算",
    body: "發文時會對上文字或照片裡的地點，並檢查紀錄有沒有在大約 500 公尺內經過。做不到就勾「單純發布風景」，那則貼文會標成風景。",
  },
  {
    kicker: "隱私",
    title: "住家附近會藏起來",
    body: "路線預設只有你看得到。分享給朋友時，住家半徑裡的點會被拿掉。排行榜也不收模擬定位和不合理的速度。",
  },
  {
    kicker: "地圖",
    title: "可以重播，也可以先下載",
    body: "紀錄頁可以沿著路線重播。在山上先下載附近圖磚，沒有訊號時地圖還在。統計頁會把每週、每月和日曆熱力圖留著。",
  },
];

export function onboardingSeen() {
  return typeof window !== "undefined" && localStorage.getItem("tata-onboarded") === "1";
}

export function Onboarding({ onDone }: { onDone: () => void }) {
  const [index, setIndex] = useState(0);
  const step = STEPS[index];
  return (
    <div className="onboard">
      <article className="glass pad stack beam" key={index}>
        <p className="kicker">{step.kicker}</p>
        <h2>{step.title}</h2>
        <p className="muted">{step.body}</p>
        <div className="row">
          {STEPS.map((item, i) => (
            <span key={item.title} className={i === index ? "chip on" : "chip"} aria-hidden="true">
              {i + 1}
            </span>
          ))}
        </div>
        <div className="row">
          {index > 0 ? (
            <button className="btn" type="button" onClick={() => setIndex((value) => value - 1)}>
              上一頁
            </button>
          ) : null}
          {index < STEPS.length - 1 ? (
            <button className="btn sand" type="button" onClick={() => setIndex((value) => value + 1)}>
              下一頁
            </button>
          ) : (
            <button
              className="btn sand"
              type="button"
              onClick={() => {
                localStorage.setItem("tata-onboarded", "1");
                onDone();
              }}
            >
              開始使用
            </button>
          )}
        </div>
      </article>
    </div>
  );
}
