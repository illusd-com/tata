"use client";

import Link from "next/link";
import { useState } from "react";
import { api, formatWhen } from "@/lib/client";
import type { PostCard } from "@/lib/types";
import { BlurImg } from "./state";

export function PostView({ post, onChange }: { post: PostCard; onChange?: (post: PostCard) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [local, setLocal] = useState(post);
  const shown = local.repostOf ?? local;
  async function act(path: string, method = "POST") {
    const previous = local;
    if (path.endsWith("/like")) {
      const next = { ...shown, liked: method === "POST", likeCount: shown.likeCount + (method === "POST" ? 1 : -1) };
      const optimistic = local.repostOf ? { ...local, repostOf: next } : next;
      setLocal(optimistic);
      onChange?.(optimistic as PostCard);
    }
    setBusy(true);
    setError("");
    try {
      const res = await api<{ post?: PostCard }>(path, { method });
      if (res.post) {
        setLocal(res.post);
        onChange?.(res.post);
      }
    } catch (err) {
      setLocal(previous);
      onChange?.(previous);
      setError(err instanceof Error ? err.message : "沒有完成");
    } finally {
      setBusy(false);
    }
  }
  return (
    <article className="glass pad stack">
      {post.repostOf ? <p className="tiny">{post.author.name} 轉發了</p> : null}
      <div className="spread">
        <Link href={`/u/${shown.author.id}`} className="row" style={{ textDecoration: "none" }}>
          {shown.author.avatarUrl ? (
            <img className="avatar" src={shown.author.avatarUrl} alt="" />
          ) : (
            <span className="avatar">{shown.author.name.slice(0, 1)}</span>
          )}
          <span>
            <strong>{shown.author.name}</strong>
            <span className="tiny" style={{ display: "block" }}>{formatWhen(shown.createdAt)}</span>
          </span>
        </Link>
        <span className="row">
          {shown.verified ? <span className="badge">實地</span> : null}
          {shown.sceneryOnly ? <span className="badge soft">風景</span> : null}
          {shown.groupHike ? <span className="badge soft">揪團</span> : null}
        </span>
      </div>
      {shown.body ? <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{shown.body}</p> : null}
      {shown.place ? (
        <Link className="tiny" href={`/mountains/${shown.place.id}`}>
          {shown.place.name}
        </Link>
      ) : null}
      {shown.groupHike && shown.groupWhen ? <p className="tiny">約 {formatWhen(shown.groupWhen)}</p> : null}
      {shown.verifyNote && !shown.verified ? <p className="tiny">{shown.verifyNote}</p> : null}
      {shown.photos.length ? (
        <div className={shown.photos.length === 1 ? "photos one" : "photos"}>
          {shown.photos.map((photo) => (
            <figure key={photo.id}>
              <BlurImg src={photo.url} alt="" />
            </figure>
          ))}
        </div>
      ) : null}
      <div className="row">
        <button className="chip" disabled={busy} onClick={() => act(`/api/posts/${shown.id}/like`, shown.liked ? "DELETE" : "POST")}>
          {shown.liked ? "已喜歡" : "喜歡"} {shown.likeCount || ""}
        </button>
        <Link className="chip" href={`/post/${shown.id}`} style={{ textDecoration: "none" }}>
          回覆 {shown.replyCount || ""}
        </Link>
        <button className="chip" disabled={busy} onClick={() => act(`/api/posts/${shown.id}/repost`)}>
          {shown.reposted ? "已轉發" : "轉發"} {shown.repostCount || ""}
        </button>
        <Report id={shown.id} />
      </div>
      {error ? <p className="error tiny">{error}</p> : null}
    </article>
  );
}

function Report({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("垃圾訊息");
  const [done, setDone] = useState(false);
  if (done) return <span className="tiny">已送出檢舉</span>;
  if (!open) {
    return (
      <button className="chip" onClick={() => setOpen(true)}>
        檢舉
      </button>
    );
  }
  return (
    <span className="row">
      <select className="field" style={{ width: "auto" }} value={reason} onChange={(e) => setReason(e.target.value)}>
        <option>垃圾訊息</option>
        <option>騷擾</option>
        <option>不實位置</option>
        <option>其他</option>
      </select>
      <button
        className="chip"
        onClick={async () => {
          await api("/api/reports", { method: "POST", body: JSON.stringify({ targetType: "post", targetId: id, reason }) });
          setDone(true);
        }}
      >
        送出
      </button>
    </span>
  );
}
