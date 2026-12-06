"use client";
import { useEffect, useState } from "react";
import { Frame } from "@/components/frame";
import { api, formatMeters } from "@/lib/client";

type Row = { rank: number; mine: boolean; distance: number; elevation: number; steps: number; hikes: number; user: { id: string; name: string } };

export default function Page() {
  return <Frame><Board /></Frame>;
}

function Board() {
  const [period, setPeriod] = useState("week");
  const [metric, setMetric] = useState("distance");
  const [scope, setScope] = useState("global");
  const [rows, setRows] = useState<Row[]>([]);
  const [mine, setMine] = useState<Row | null>(null);
  useEffect(() => {
    api<{ rows: Row[]; mine: Row | null }>(`/api/leaderboards?period=${period}&metric=${metric}&scope=${scope}`)
      .then((res) => { setRows(res.rows); setMine(res.mine); })
      .catch(() => undefined);
  }, [period, metric, scope]);
  const value = (row: Row) => metric === "elevation" ? `${Math.round(row.elevation)} 公尺` : metric === "steps" ? `${row.steps} 步` : metric === "hikes" ? `${row.hikes} 筆` : formatMeters(row.distance);
  return (
    <div className="stack">
      <h2>排行榜</h2>
      <p className="tiny">只計算乾淨紀錄。速度太快、模擬定位或步數不合理的紀錄不會進榜。</p>
      <div className="row">
        {[["week", "本週"], ["month", "本月"], ["all", "全部"]].map(([id, label]) => (
          <button key={id} className={period === id ? "chip on" : "chip"} onClick={() => setPeriod(id)}>{label}</button>
        ))}
      </div>
      <div className="row">
        {[["distance", "距離"], ["elevation", "爬升"], ["steps", "步數"], ["hikes", "次數"]].map(([id, label]) => (
          <button key={id} className={metric === id ? "chip on" : "chip"} onClick={() => setMetric(id)}>{label}</button>
        ))}
      </div>
      <div className="row">
        <button className={scope === "global" ? "chip on" : "chip"} onClick={() => setScope("global")}>所有人</button>
        <button className={scope === "friends" ? "chip on" : "chip"} onClick={() => setScope("friends")}>朋友</button>
      </div>
      {rows.map((row) => (
        <div key={row.user.id} className={row.mine ? "glass pad beam" : "glass pad"}>
          <strong>{row.rank}. {row.user.name}</strong>
          <span className="tiny"> {value(row)}</span>
        </div>
      ))}
      {mine && !rows.some((row) => row.mine) ? <p className="banner">你的名次是第 {mine.rank}，{value(mine)}</p> : null}
      {!rows.length ? <p className="muted">這個榜還沒有合格的紀錄。</p> : null}
    </div>
  );
}
