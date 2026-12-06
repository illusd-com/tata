"use client";

import { useEffect, useState } from "react";
import { api, formatDuration, formatMeters } from "@/lib/client";
import type { SharedHike } from "@/lib/types";
import { TrackMap } from "./map-view";

export function ShareView({ token, initial, error }: { token: string; initial: SharedHike | null; error: string }) {
  const [hike, setHike] = useState(initial);
  const [message, setMessage] = useState(error);
  useEffect(() => {
    if (!hike || hike.status === "completed") return;
    const timer = window.setInterval(() => {
      api<{ hike: SharedHike }>(`/api/share/${token}`)
        .then((res) => setHike(res.hike))
        .catch((err) => setMessage(err instanceof Error ? err.message : "更新失敗"));
    }, 15000);
    return () => window.clearInterval(timer);
  }, [hike, token]);
  if (!hike) return <p className="error">{message || "這條分享連結已經關閉。"}</p>;
  return (
    <div className="stack">
      <p className="kicker">{hike.status === "completed" ? "已結束的紀錄" : "紀錄進行中"}</p>
      <h2>{hike.title}</h2>
      <p className="muted">{hike.authorName} 把這條路線分享給你。這不是公開動態。</p>
      {hike.masked ? <p className="banner">住家附近的軌跡已隱藏。</p> : null}
      <div className="stats">
        <div className="stat"><b>{formatDuration(hike.durationMs)}</b><span>時間</span></div>
        <div className="stat"><b>{formatMeters(hike.distanceM)}</b><span>距離</span></div>
        <div className="stat"><b>{Math.round(hike.elevationGainM)}</b><span>爬升 公尺</span></div>
        <div className="stat"><b>{hike.steps ?? "—"}</b><span>{hike.stepsEstimated ? "步數（估算）" : "步數"}</span></div>
      </div>
      <TrackMap segments={hike.segments} />
    </div>
  );
}
