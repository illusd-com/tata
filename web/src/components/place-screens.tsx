"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/lib/client";
import type { Place, PostCard, PublicUser } from "@/lib/types";
import { TrackMap } from "./map-view";
import { PostView } from "./post-card";

export function MountainListScreen() {
  const [q, setQ] = useState("");
  const [places, setPlaces] = useState<Place[]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    api<{ places: Place[] }>(`/api/places?q=${encodeURIComponent(q)}`)
      .then((res) => setPlaces(res.places))
      .catch((err) => setError(err instanceof Error ? err.message : "讀不到山岳"));
  }, [q]);
  return (
    <div className="stack">
      <p className="kicker">山岳</p>
      <h2>臺灣的山與景</h2>
      <input className="field" value={q} onChange={(e) => setQ(e.target.value)} placeholder="搜尋山名" />
      {error ? <p className="error">{error}</p> : null}
      {places.map((place) => (
        <Link key={place.id} href={`/mountains/${place.id}`} className="glass pad spread" style={{ textDecoration: "none" }}>
          <span>
            <strong>{place.name}</strong>
            <span className="tiny" style={{ display: "block" }}>{place.region} · {place.kind === "mountain" ? "山" : "景點"}</span>
          </span>
          <span>{place.elevationM ? `${Math.round(place.elevationM)} m` : ""}</span>
        </Link>
      ))}
    </div>
  );
}

export function MountainScreen({ id }: { id: string }) {
  const [place, setPlace] = useState<Place | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    api<{ place: Place }>(`/api/places/${id}`)
      .then((res) => setPlace(res.place))
      .catch((err) => setError(err instanceof Error ? err.message : "讀不到地點"));
  }, [id]);
  if (error) return <p className="error">{error}</p>;
  if (!place) return <p className="muted">讀取中…</p>;
  return (
    <div className="stack">
      <p className="kicker">{place.region}</p>
      <h2>{place.name}</h2>
      <p className="muted">{place.summary}</p>
      <p>{place.difficulty}{place.elevationM ? ` · 海拔 ${Math.round(place.elevationM)} 公尺` : ""}</p>
      <Weather lat={place.lat} lng={place.lng} />
      <TrackMap pin={{ lat: place.lat, lng: place.lng }} />
      <p className="tiny">
        資料來源：<a href={place.sourceUrl}>{place.sourceTitle}</a>
      </p>
      <div className="row">
        <Link className="btn sand" href={`/compose?placeId=${place.id}`}>在這裡發文</Link>
        <Link className="btn" href={`/compose?placeId=${place.id}&group=1`}>揪團</Link>
        <Link className="btn" href={`/partners?placeId=${place.id}`}>找山友</Link>
      </div>
    </div>
  );
}

function Weather({ lat, lng }: { lat: number; lng: number }) {
  const [text, setText] = useState("");
  useEffect(() => {
    api<{ weather: { summary: string; temperatureC: number | null; credit: string } }>(`/api/weather?lat=${lat}&lng=${lng}`)
      .then((res) => setText(`${res.weather.summary}${res.weather.temperatureC == null ? "" : ` ${Math.round(res.weather.temperatureC)}°C`} · ${res.weather.credit}`))
      .catch(() => setText(""));
  }, [lat, lng]);
  return text ? <p className="tiny">{text}</p> : null;
}

export function PartnersScreen({ placeId }: { placeId: string }) {
  const [places, setPlaces] = useState<Place[]>([]);
  const [selected, setSelected] = useState(placeId);
  const [partners, setPartners] = useState<{ user: PublicUser; label: string }[]>([]);
  const [posts, setPosts] = useState<PostCard[]>([]);
  useEffect(() => {
    api<{ places: Place[] }>("/api/places").then((res) => setPlaces(res.places)).catch(() => undefined);
  }, []);
  useEffect(() => {
    if (!selected) return;
    api<{ partners: { user: PublicUser; label: string }[]; posts: PostCard[] }>(`/api/partners?placeId=${selected}`)
      .then((res) => {
        setPartners(res.partners);
        setPosts(res.posts);
      })
      .catch(() => undefined);
  }, [selected]);
  return (
    <div className="stack">
      <p className="kicker">夥伴</p>
      <h2>找一起走的人</h2>
      <p className="muted">只顯示近期在這個山域有紀錄的人，不會露出當下的精確位置。</p>
      <select className="field" value={selected} onChange={(e) => setSelected(e.target.value)}>
        <option value="">選擇一座山</option>
        {places.map((place) => (
          <option key={place.id} value={place.id}>{place.name}</option>
        ))}
      </select>
      {partners.map((partner) => (
        <Link key={partner.user.id} href={`/u/${partner.user.id}`} className="glass pad" style={{ textDecoration: "none" }}>
          <strong>{partner.user.name}</strong>
          <p className="tiny">{partner.label}</p>
        </Link>
      ))}
      {!partners.length && selected ? <p className="muted">這個山域目前沒有其他可顯示的山友。</p> : null}
      {posts.map((post) => <PostView key={post.id} post={post} />)}
    </div>
  );
}
