"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api, formatMeters } from "@/lib/client";
import type { Achievement, Announcement, Me, Place } from "@/lib/types";
import { TrackMap } from "./map-view";
import { Swatches, useMe } from "./state";

export function SettingsScreen() {
  const { me, refresh } = useMe();
  const router = useRouter();
  const [form, setForm] = useState<Partial<Me>>({});
  const [confirm, setConfirm] = useState("");
  const [message, setMessage] = useState("");
  const [install, setInstall] = useState<BeforeInstallPromptEvent | null>(null);
  useEffect(() => {
    if (me) setForm(me);
  }, [me]);
  useEffect(() => {
    const onPrompt = (event: Event) => {
      event.preventDefault();
      setInstall(event as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);
  if (!me) return <p className="muted">請先登入。</p>;
  const accent = form.accent || me.accent;
  return (
    <div className="stack">
      <h2>設定</h2>
      <Link href={`/u/${me.id}`}>查看個人頁</Link>
      <label>名字<input className="field" value={form.name || ""} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
      <label>簡介<textarea className="field" value={form.bio || ""} onChange={(e) => setForm({ ...form, bio: e.target.value })} /></label>
      <Swatches value={accent} onChange={(value) => setForm({ ...form, accent: value as Me["accent"] })} />
      <div className="glass pad stack">
        <strong>住家隱蔽範圍</strong>
        <p className="muted">分享路線時，這個半徑裡的點會被拿掉。點地圖設定住家，不會公開給別人。</p>
        <TrackMap
          pin={form.homeLat != null && form.homeLng != null ? { lat: form.homeLat, lng: form.homeLng } : null}
          onPick={(point) => setForm({ ...form, homeLat: point.lat, homeLng: point.lng })}
        />
        <label>半徑 {form.homeRadiusM || me.homeRadiusM} 公尺
          <input type="range" min={100} max={3000} value={form.homeRadiusM || me.homeRadiusM} onChange={(e) => setForm({ ...form, homeRadiusM: Number(e.target.value) })} />
        </label>
        <button className="btn ghost" type="button" onClick={() => setForm({ ...form, homeLat: null, homeLng: null })}>清除住家位置</button>
      </div>
      <button
        className="btn sand"
        onClick={async () => {
          await api("/api/me", {
            method: "PATCH",
            body: JSON.stringify({
              name: form.name,
              bio: form.bio,
              accent: form.accent,
              homeLat: form.homeLat ?? null,
              homeLng: form.homeLng ?? null,
              homeRadiusM: form.homeRadiusM,
            }),
          });
          await refresh();
          setMessage("已儲存。");
        }}
      >
        儲存
      </button>
      {message ? <p>{message}</p> : null}
      {install ? (
        <button className="btn" onClick={async () => { await install.prompt(); setInstall(null); }}>安裝到主畫面</button>
      ) : (
        <p className="tiny">用瀏覽器的「加入主畫面」可以安裝踏踏。安裝後，沒網路也能打開你存過的紀錄。</p>
      )}
      <div className="row">
        <Link href="/stats">統計</Link>
        <Link href="/help">說明</Link>
        <Link href="/sos">安全</Link>
        <Link href="/leaderboards">排行榜</Link>
        <Link href="/achievements">成就</Link>
        <Link href="/announcements">公告</Link>
        <Link href="/privacy">隱私</Link>
        <Link href="/terms">條款</Link>
      </div>
      <button className="btn" onClick={async () => { await api("/api/auth/logout", { method: "POST", body: "{}" }); await refresh(); router.push("/"); }}>登出</button>
      <div className="glass pad stack">
        <strong>刪除帳號</strong>
        <p className="muted">會刪掉紀錄、貼文、照片與登入階段。輸入「刪除」後才會執行。</p>
        <input className="field" value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="刪除" />
        <button
          className="btn"
          onClick={async () => {
            await api("/api/me", { method: "DELETE", body: JSON.stringify({ confirm }) });
            await refresh();
            router.push("/");
          }}
        >
          刪除帳號
        </button>
      </div>
    </div>
  );
}

type BeforeInstallPromptEvent = Event & { prompt: () => Promise<void> };

export function AchievementsScreen() {
  const [data, setData] = useState<{ stats: { distanceM: number; elevationGainM: number; hikes: number; peaks: number }; achievements: Achievement[] } | null>(null);
  useEffect(() => {
    api<NonNullable<typeof data>>("/api/achievements").then(setData).catch(() => undefined);
  }, []);
  if (!data) return <p className="muted">讀取成就…</p>;
  return (
    <div className="stack">
      <h2>成就</h2>
      <p className="muted">累積 {formatMeters(data.stats.distanceM)} · 爬升 {Math.round(data.stats.elevationGainM)} 公尺 · {data.stats.peaks} 座山</p>
      {data.achievements.map((item) => (
        <article key={item.id} className={item.earned ? "glass pad beam" : "glass pad"}>
          <div className="spread"><strong>{item.title}</strong><span className="tiny">{item.earned ? "已達成" : `${Math.round((item.progress / item.goal) * 100)}%`}</span></div>
          <p className="muted" style={{ marginBottom: 0 }}>{item.detail}</p>
        </article>
      ))}
    </div>
  );
}

export function AnnouncementsScreen() {
  const { me } = useMe();
  const [items, setItems] = useState<Announcement[]>([]);
  const [admin, setAdmin] = useState(false);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [reports, setReports] = useState<{ id: string; reporterName: string; reason: string; targetType: string }[]>([]);
  async function load() {
    const res = await api<{ announcements: Announcement[]; admin: boolean }>("/api/announcements");
    setItems(res.announcements);
    setAdmin(res.admin);
    if (res.admin) {
      const extra = await api<{ reports: typeof reports }>("/api/admin/reports");
      setReports(extra.reports);
    }
  }
  useEffect(() => {
    load().catch(() => undefined);
  }, []);
  return (
    <div className="stack">
      <h2>公告</h2>
      {admin ? (
        <form
          className="glass pad stack"
          onSubmit={async (event) => {
            event.preventDefault();
            await api("/api/announcements", { method: "POST", body: JSON.stringify({ title, body, pinned: true }) });
            setTitle("");
            setBody("");
            await load();
          }}
        >
          <p className="kicker">管理員</p>
          <input className="field" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="標題" />
          <textarea className="field" value={body} onChange={(e) => setBody(e.target.value)} placeholder="公告內容" />
          <button className="btn sand" type="submit">發布公告</button>
        </form>
      ) : null}
      {items.map((item) => (
        <article key={item.id} className="glass pad" onClick={() => api(`/api/announcements/${item.id}/read`, { method: "POST", body: "{}" }).then(load)}>
          <div className="spread"><strong>{item.title}</strong>{item.read ? <span className="tiny">已讀</span> : <span className="badge">未讀</span>}</div>
          <p style={{ whiteSpace: "pre-wrap" }}>{item.body}</p>
          <p className="tiny">{item.authorName}</p>
        </article>
      ))}
      {admin && reports.length ? (
        <section className="stack">
          <h3>檢舉</h3>
          {reports.map((item) => (
            <p key={item.id} className="glass pad">{item.reporterName} · {item.targetType} · {item.reason}</p>
          ))}
        </section>
      ) : null}
      {me?.admin ? null : null}
    </div>
  );
}

export function LoginScreen() {
  return (
    <div className="hero">
      <p className="kicker">SPLINKLEZ</p>
      <h1>踏踏</h1>
      <p style={{ fontSize: 20, maxWidth: 480 }}>
        最真實的爬山紀錄。軌跡只留給你，說你去過，就要有走過的證據。登入之後才能看動態、山岳和自己的路線。
      </p>
      <a className="btn sand" href="/api/auth/google">使用 Google 登入</a>
      <p className="tiny">第一次登入就會建立帳號。沒有另外的註冊表單。</p>
      <div className="row">
        <Link href="/privacy">隱私</Link>
        <Link href="/terms">使用條款</Link>
      </div>
    </div>
  );
}

export function Landing() {
  const { me, loading } = useMe();
  const router = useRouter();
  useEffect(() => {
    if (!loading && me) router.replace("/feed");
  }, [loading, me, router]);
  return (
    <div className="hero">
      <p className="kicker">SPLINKLEZ</p>
      <h1>踏踏</h1>
      <p style={{ fontSize: 20, maxWidth: 460 }}>最真實的爬山紀錄。軌跡留在你自己這裡，說你去過，就要有走過的證據。</p>
      <div className="row">
        <Link className="btn sand" href="/login">使用 Google 登入</Link>
      </div>
    </div>
  );
}

export function placeName(place: Place) {
  return place.name;
}
