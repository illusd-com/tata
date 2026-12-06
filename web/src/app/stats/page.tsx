"use client";

import { useEffect, useState } from "react";
import { Frame } from "@/components/frame";
import { api, formatMeters } from "@/lib/client";

type Bucket = { label: string; distance: number; elevation: number; steps: number; hikes: number };
type Day = Bucket & { date: string };

export default function Page() {
  return (
    <Frame>
      <Dashboard />
    </Frame>
  );
}

function Dashboard() {
  const [weeks, setWeeks] = useState<Bucket[]>([]);
  const [months, setMonths] = useState<Bucket[]>([]);
  const [days, setDays] = useState<Day[]>([]);
  const [span, setSpan] = useState<"week" | "month">("week");
  const [metric, setMetric] = useState<"distance" | "elevation" | "steps">("distance");
  useEffect(() => {
    api<{ weeks: Bucket[]; months: Bucket[]; days: Day[] }>("/api/stats")
      .then((res) => {
        setWeeks(res.weeks);
        setMonths(res.months);
        setDays(res.days);
      })
      .catch(() => undefined);
  }, []);
  const series = span === "week" ? weeks : months;
  const max = Math.max(1, ...series.map((item) => item[metric]));
  const label = (item: Bucket) =>
    metric === "distance" ? formatMeters(item.distance) : metric === "elevation" ? `${Math.round(item.elevation)}` : `${item.steps}`;
  const heat = heatmap(days);
  const hottest = Math.max(1, ...heat.map((cell) => cell.distance));
  return (
    <div className="stack">
      <p className="kicker">統計</p>
      <h2>你走過的節奏</h2>
      <div className="row">
        <button className={span === "week" ? "chip on" : "chip"} onClick={() => setSpan("week")}>每週</button>
        <button className={span === "month" ? "chip on" : "chip"} onClick={() => setSpan("month")}>每月</button>
      </div>
      <div className="row">
        <button className={metric === "distance" ? "chip on" : "chip"} onClick={() => setMetric("distance")}>距離</button>
        <button className={metric === "elevation" ? "chip on" : "chip"} onClick={() => setMetric("elevation")}>爬升</button>
        <button className={metric === "steps" ? "chip on" : "chip"} onClick={() => setMetric("steps")}>步數</button>
      </div>
      <div className="glass pad">
        {series.length ? (
          <div className="bars">
            {series.map((item) => (
              <div className="bar-col" key={item.label} title={label(item)}>
                <div className="bar" style={{ height: `${Math.max(8, (item[metric] / max) * 100)}%` }} />
                <span className="tiny">{item.label.slice(5)}</span>
              </div>
            ))}
          </div>
        ) : (
          <p className="muted">完成幾筆乾淨紀錄之後，這裡會長出柱狀圖。</p>
        )}
      </div>
      <h2>日曆</h2>
      <p className="tiny">最近十六週。顏色越深，那天走得越遠。</p>
      <div className="glass pad">
        <div className="heat">
          {heat.map((cell) => (
            <i
              key={cell.date}
              title={`${cell.date} ${formatMeters(cell.distance)}`}
              style={{ background: `rgba(165, 189, 201, ${cell.distance ? 0.18 + 0.82 * (cell.distance / hottest) : 0.08})` }}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

function heatmap(days: Day[]) {
  const byDate = new Map(days.map((day) => [day.date, day]));
  const today = new Date();
  const cells: { date: string; distance: number }[] = [];
  for (let i = 16 * 7 - 1; i >= 0; i--) {
    const date = new Date(today.getTime() - i * 864e5);
    const key = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Taipei" }).format(date);
    cells.push({ date: key, distance: byDate.get(key)?.distance ?? 0 });
  }
  return cells;
}
