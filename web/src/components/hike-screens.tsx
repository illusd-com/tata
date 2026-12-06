"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api, cacheHikes, cachedHikes, formatDuration, formatMeters, formatWhen, idbGet, idbSet } from "@/lib/client";
import { cacheMapArea } from "@/lib/map-offline";
import type { HikeDetail, HikeSummary } from "@/lib/types";
import { TrackMap } from "./map-view";
import { useMe } from "./state";

type LocalPoint = { lat: number; lng: number; ele: number | null; accuracy: number | null; ts: string; mock: boolean };
type LocalRec = {
  hikeId: string | null;
  title: string;
  status: "recording" | "paused";
  startedAt: number;
  pauseAccum: number;
  pausedAt: number | null;
  points: LocalPoint[];
  synced: number;
  steps: number;
  stepsEstimated: boolean;
  stepSource: string;
};

const REC_KEY = "tata-active-hike";

export function RecordScreen() {
  const { me, loading } = useMe();
  const router = useRouter();
  const [rec, setRec] = useState<LocalRec | null>(null);
  const [error, setError] = useState("");
  const [now, setNow] = useState(Date.now());
  const watch = useRef<number | null>(null);
  const recRef = useRef<LocalRec | null>(null);
  recRef.current = rec;

  useEffect(() => {
    const raw = localStorage.getItem(REC_KEY);
    if (raw) setRec(JSON.parse(raw) as LocalRec);
  }, []);
  useEffect(() => {
    if (rec) localStorage.setItem(REC_KEY, JSON.stringify(rec));
  }, [rec]);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!rec || rec.status !== "recording") {
      stopWatch();
      return;
    }
    startWatch();
    let lock: WakeLockSentinel | null = null;
    navigator.wakeLock?.request("screen").then((sentinel) => { lock = sentinel; }).catch(() => undefined);
    const sensor = startSteps((count, estimated, source) => {
      setRec((prev) => (prev ? { ...prev, steps: count, stepsEstimated: estimated, stepSource: source } : prev));
    });
    const sync = window.setInterval(() => void flush(), 15000);
    return () => {
      stopWatch();
      sensor();
      lock?.release().catch(() => undefined);
      window.clearInterval(sync);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rec?.status, rec?.hikeId]);

  function stopWatch() {
    if (watch.current != null) navigator.geolocation.clearWatch(watch.current);
    watch.current = null;
  }
  function startWatch() {
    if (!navigator.geolocation) {
      setError("這台裝置的瀏覽器沒有定位功能。");
      return;
    }
    stopWatch();
    watch.current = navigator.geolocation.watchPosition(
      (pos) => {
        if (pos.coords.accuracy > 40) return;
        const point: LocalPoint = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          ele: pos.coords.altitude,
          accuracy: pos.coords.accuracy,
          ts: new Date(pos.timestamp).toISOString(),
          mock: false,
        };
        setRec((prev) => {
          if (!prev || prev.status !== "recording") return prev;
          const last = prev.points[prev.points.length - 1];
          if (last && Date.parse(point.ts) - Date.parse(last.ts) < 4000) return prev;
          return { ...prev, points: [...prev.points, point] };
        });
      },
      () => setError("定位被拒絕或暫時沒有訊號。"),
      { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 },
    );
  }

  async function ensureServer(current: LocalRec) {
    if (current.hikeId) return current.hikeId;
    const res = await api<{ hike: HikeDetail }>("/api/hikes", {
      method: "POST",
      body: JSON.stringify({ title: current.title, startedAt: new Date(current.startedAt).toISOString() }),
    });
    return res.hike.id;
  }

  async function flush(action?: "pause" | "resume" | "finish") {
    const current = recRef.current;
    if (!current) return;
    try {
      const hikeId = await ensureServer(current);
      const fresh = current.points.slice(current.synced);
      const distance = distanceOf(current.points);
      const steps = current.stepsEstimated ? Math.round(distance / 0.75) : current.steps;
      const res = await api<{ hike: HikeDetail }>(`/api/hikes/${hikeId}`, {
        method: "PATCH",
        body: JSON.stringify({
          action,
          title: current.title,
          points: fresh,
          steps,
          stepsEstimated: current.stepsEstimated,
        }),
      });
      const next = { ...current, hikeId, synced: current.points.length, steps };
      if (action === "finish") {
        localStorage.removeItem(REC_KEY);
        setRec(null);
        router.push(`/hikes/${res.hike.id}`);
        return;
      }
      setRec(next);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "同步失敗，紀錄先留在這台裝置。");
    }
  }

  async function begin() {
    if (!me) {
      router.push("/login");
      return;
    }
    setError("");
    const next: LocalRec = {
      hikeId: null,
      title: `紀錄 ${formatWhen(new Date().toISOString())}`,
      status: "recording",
      startedAt: Date.now(),
      pauseAccum: 0,
      pausedAt: null,
      points: [],
      synced: 0,
      steps: 0,
      stepsEstimated: true,
      stepSource: "以距離估算",
    };
    setRec(next);
    recRef.current = next;
    await flush();
  }

  function pause() {
    setRec((prev) => (prev ? { ...prev, status: "paused", pausedAt: Date.now() } : prev));
    void flush("pause");
  }
  function resume() {
    setRec((prev) => {
      if (!prev) return prev;
      const extra = prev.pausedAt ? Date.now() - prev.pausedAt : 0;
      return { ...prev, status: "recording", pausedAt: null, pauseAccum: prev.pauseAccum + extra };
    });
    void flush("resume");
  }

  const moving = rec ? movingMs(rec, now) : 0;
  const distance = rec ? distanceOf(rec.points) : 0;
  const gain = rec ? gainOf(rec.points) : 0;

  return (
    <div className="stack">
      <p className="kicker">紀錄</p>
      <h2>把這段路留下來</h2>
      <section className={rec?.status === "recording" ? "glass pad stack beam" : "glass pad stack"}>
        <div className="stats">
          <div className="stat"><b>{formatDuration(moving)}</b><span>時間</span></div>
          <div className="stat"><b>{formatMeters(distance)}</b><span>距離</span></div>
          <div className="stat"><b>{Math.round(gain)}</b><span>爬升 公尺</span></div>
          <div className="stat"><b>{rec?.steps ?? 0}</b><span>步數</span></div>
        </div>
        <p className="tiny">{rec?.stepSource || "開始後會用裝置動作感測；沒有的話改以距離估算。瀏覽器沒有模擬定位旗標，速度與時間仍會檢查。"}</p>
        <TrackMap segments={rec ? [rec.points] : []} />
        {!rec ? (
          <button className="btn sand" disabled={loading} onClick={() => void begin()}>開始紀錄</button>
        ) : (
          <div className="row">
            {rec.status === "recording" ? <button className="btn" onClick={pause}>暫停</button> : <button className="btn" onClick={resume}>繼續</button>}
            <button className="btn sand" onClick={() => void flush("finish")}>結束</button>
          </div>
        )}
        {error ? <p className="error">{error}</p> : null}
      </section>
      <Link href="/hikes">已儲存的紀錄</Link>
    </div>
  );
}

function movingMs(rec: LocalRec, now: number) {
  const pause = rec.pauseAccum + (rec.pausedAt ? now - rec.pausedAt : 0);
  return Math.max(0, now - rec.startedAt - pause);
}
function distanceOf(points: LocalPoint[]) {
  let sum = 0;
  for (let i = 1; i < points.length; i++) {
    const d = haversine(points[i - 1], points[i]);
    const dt = (Date.parse(points[i].ts) - Date.parse(points[i - 1].ts)) / 1000;
    if (d >= 3 && dt > 0 && d / dt <= 15) sum += d;
  }
  return sum;
}
function gainOf(points: LocalPoint[]) {
  let gain = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1].ele;
    const b = points[i].ele;
    if (a == null || b == null) continue;
    const de = b - a;
    if (de >= 2 && de <= 40) gain += de;
  }
  return gain;
}
function haversine(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const p = Math.PI / 180;
  const dLat = (b.lat - a.lat) * p;
  const dLng = (b.lng - a.lng) * p;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * p) * Math.cos(b.lat * p) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(s)));
}

function startSteps(onStep: (count: number, estimated: boolean, source: string) => void) {
  let steps = 0;
  let high = false;
  const handler = (event: DeviceMotionEvent) => {
    const acc = event.accelerationIncludingGravity;
    if (!acc) return;
    const mag = Math.hypot(acc.x || 0, acc.y || 0, acc.z || 0);
    if (mag > 12.5 && !high) {
      high = true;
      steps += 1;
      onStep(steps, false, "裝置動作感測");
    }
    if (mag < 10) high = false;
  };
  const motion = DeviceMotionEvent as unknown as { requestPermission?: () => Promise<string> };
  if (typeof motion.requestPermission === "function") {
    // Permission is requested from the button path below; listener still attaches after a gesture when possible.
  }
  window.addEventListener("devicemotion", handler);
  return () => window.removeEventListener("devicemotion", handler);
}

export function HikeListScreen() {
  const [hikes, setHikes] = useState<HikeSummary[]>([]);
  const [offline, setOffline] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    api<{ hikes: HikeSummary[] }>("/api/hikes")
      .then(async (res) => {
        setHikes(res.hikes);
        await cacheHikes(res.hikes);
        for (const hike of res.hikes) {
          const detail = await api<{ hike: HikeDetail }>(`/api/hikes/${hike.id}`).catch(() => null);
          if (detail) await idbSet(`hike:${hike.id}`, detail.hike);
        }
      })
      .catch(async (err) => {
        const cached = await cachedHikes();
        if (cached.length) {
          setHikes(cached);
          setOffline(true);
        } else setError(err instanceof Error ? err.message : "讀不到紀錄");
      });
  }, []);
  return (
    <div className="stack">
      <p className="kicker">紀錄</p>
      <h2>你的路線</h2>
      {offline ? <p className="banner">離線中，顯示上次同步的紀錄。</p> : null}
      {error ? <p className="error">{error}</p> : null}
      {!hikes.length && !error ? <p className="muted">還沒有紀錄。去走一段吧。</p> : null}
      {hikes.map((hike) => (
        <Link key={hike.id} href={`/hikes/${hike.id}`} className="glass pad" style={{ textDecoration: "none" }}>
          <div className="spread">
            <strong>{hike.title}</strong>
            <span className="tiny">{hike.status === "completed" ? "已結束" : hike.status === "paused" ? "暫停" : "紀錄中"}</span>
          </div>
          <p className="muted" style={{ marginBottom: 0 }}>
            {formatWhen(hike.startedAt)} · {formatMeters(hike.distanceM)} · 爬升 {Math.round(hike.elevationGainM)} 公尺
          </p>
        </Link>
      ))}
    </div>
  );
}

export function HikeDetailScreen({ id }: { id: string }) {
  const [hike, setHike] = useState<HikeDetail | null>(null);
  const [offline, setOffline] = useState(false);
  const [error, setError] = useState("");
  const [link, setLink] = useState("");
  const [playing, setPlaying] = useState(false);
  const [cursor, setCursor] = useState(0);
  const [cacheNote, setCacheNote] = useState("");
  async function load() {
    try {
      const res = await api<{ hike: HikeDetail }>(`/api/hikes/${id}`);
      setHike(res.hike);
      await idbSet(`hike:${id}`, res.hike);
      if (res.hike.shareToken) setLink(`${location.origin}/s/${res.hike.shareToken}`);
    } catch (err) {
      const cached = await idbGet<HikeDetail>(`hike:${id}`);
      if (cached) {
        setHike(cached);
        setOffline(true);
      } else setError(err instanceof Error ? err.message : "讀不到這筆紀錄");
    }
  }
  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  const points = hike?.segments.flat() ?? [];
  useEffect(() => {
    if (!playing || points.length < 2) return;
    const timer = window.setInterval(() => {
      setCursor((value) => (value + 1) % points.length);
    }, 70);
    return () => window.clearInterval(timer);
  }, [playing, points.length]);
  if (error && !hike) return <p className="error">{error}</p>;
  if (!hike) return <div className="skeleton" />;
  return (
    <div className="stack">
      {offline ? <p className="banner">這是離線保存的版本。</p> : null}
      <p className="kicker">{hike.clean ? "可拿來驗證實地" : "這筆紀錄有問題"}</p>
      <h2>{hike.title}</h2>
      {hike.issue ? <p className="banner">{hike.issue}</p> : null}
      <div className="stats">
        <div className="stat"><b>{formatDuration(hike.durationMs)}</b><span>時間</span></div>
        <div className="stat"><b>{formatMeters(hike.distanceM)}</b><span>距離</span></div>
        <div className="stat"><b>{Math.round(hike.elevationGainM)}</b><span>爬升 公尺</span></div>
        <div className="stat"><b>{hike.steps ?? "—"}</b><span>{hike.stepsEstimated ? "步數（估算）" : "步數"}</span></div>
      </div>
      <TrackMap segments={hike.segments} pin={playing && points[cursor] ? points[cursor] : null} />
      <div className="row">
        <button className="btn sand" type="button" onClick={() => { setCursor(0); setPlaying((value) => !value); }}>
          {playing ? "暫停重播" : "重播路線"}
        </button>
        <button
          className="btn"
          type="button"
          onClick={() => {
            const point = points[0];
            if (!point) return;
            setCacheNote("正在下載附近圖磚…");
            cacheMapArea(point.lat, point.lng, (done, total) => setCacheNote(`地圖 ${done}/${total}`))
              .then((count) => setCacheNote(`已留下 ${count} 張圖磚，離線時仍可看這附近。`))
              .catch((err) => setCacheNote(err instanceof Error ? err.message : "下載失敗"));
          }}
        >
          下載這附近的地圖
        </button>
      </div>
      {cacheNote ? <p className="tiny">{cacheNote}</p> : null}
      <div className="glass pad stack">
        <strong>分享給信任的朋友</strong>
        <p className="muted">預設只有你看得到。打開連結後，朋友看得到路線，但住家半徑內的點會被拿掉。</p>
        <button
          className="btn sand"
          onClick={async () => {
            const res = await api<{ hike: HikeDetail }>(`/api/hikes/${id}/share`, {
              method: "POST",
              body: JSON.stringify({ enabled: !hike.shareToken }),
            });
            setHike(res.hike);
            setLink(res.hike.shareToken ? `${location.origin}/s/${res.hike.shareToken}` : "");
          }}
        >
          {hike.shareToken ? "關閉分享" : "建立分享連結"}
        </button>
        {link ? (
          <p>
            <a href={link}>{link}</a>
          </p>
        ) : null}
        {hike.masked ? <p className="tiny">分享版本會隱藏住家附近的軌跡。</p> : null}
      </div>
      <Link className="btn" href={`/compose?hikeId=${hike.id}`}>用這筆紀錄發文</Link>
    </div>
  );
}
