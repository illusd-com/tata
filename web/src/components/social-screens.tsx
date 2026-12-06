"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api, formatWhen, preparePhoto } from "@/lib/client";
import type { Announcement, Notice, Place, PostCard, PublicUser, VerifyResult } from "@/lib/types";
import { PostView } from "./post-card";
import { useMe } from "./state";

export function FeedScreen() {
  const [tab, setTab] = useState<"all" | "following">("all");
  const [posts, setPosts] = useState<PostCard[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [fresh, setFresh] = useState(false);
  const seen = useRef<string | null>(null);

  async function load(reset: boolean) {
    const query = new URLSearchParams({ tab });
    if (!reset && cursor) query.set("cursor", cursor);
    const res = await api<{ posts: PostCard[]; announcements: Announcement[]; nextCursor: string | null }>(`/api/feed?${query}`);
    setPosts((list) => (reset ? res.posts : [...list, ...res.posts]));
    if (reset) setAnnouncements(res.announcements);
    setCursor(res.nextCursor);
    if (reset && res.posts[0]) seen.current = res.posts[0].id;
    setError("");
  }

  useEffect(() => {
    setLoading(true);
    setCursor(null);
    load(true)
      .catch((err) => setError(err instanceof Error ? err.message : "讀不到動態"))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      api<{ posts: PostCard[] }>(`/api/feed?tab=${tab}&limit=1`)
        .then((res) => {
          const latest = res.posts[0]?.id;
          if (latest && seen.current && latest !== seen.current) setFresh(true);
        })
        .catch(() => undefined);
    }, 30000);
    return () => window.clearInterval(timer);
  }, [tab]);

  useEffect(() => {
    let startY = 0;
    const start = (event: TouchEvent) => {
      if (window.scrollY <= 0) startY = event.touches[0].clientY;
    };
    const end = (event: TouchEvent) => {
      if (startY && event.changedTouches[0].clientY - startY > 70 && window.scrollY <= 0) void load(true);
      startY = 0;
    };
    window.addEventListener("touchstart", start, { passive: true });
    window.addEventListener("touchend", end);
    return () => {
      window.removeEventListener("touchstart", start);
      window.removeEventListener("touchend", end);
    };
  });

  return (
    <div className="stack">
      <div className="spread">
        <h2>動態</h2>
        <Link className="btn sand" href="/compose">發布</Link>
      </div>
      <div className="row">
        <button className={tab === "all" ? "chip on" : "chip"} onClick={() => setTab("all")}>全部</button>
        <button className={tab === "following" ? "chip on" : "chip"} onClick={() => setTab("following")}>追蹤中</button>
        <Link className="chip" href="/leaderboards">排行榜</Link>
        <Link className="chip" href="/announcements">公告</Link>
      </div>
      {fresh ? (
        <button className="pill" onClick={() => { setFresh(false); void load(true); }}>新貼文</button>
      ) : null}
      {announcements.map((item) => (
        <Link key={item.id} href="/announcements" className="glass pad" style={{ textDecoration: "none" }}>
          <p className="kicker">公告</p>
          <strong>{item.title}</strong>
          <p className="muted" style={{ marginBottom: 0 }}>{item.body.slice(0, 80)}</p>
        </Link>
      ))}
      {loading ? <div className="skeleton" /> : null}
      {error ? <p className="error">{error}</p> : null}
      {posts.map((post) => (
        <PostView key={post.id} post={post} onChange={(next) => setPosts((list) => list.map((item) => (item.id === next.id ? next : item)))} />
      ))}
      {!loading && !posts.length && !error ? (
        <p className="muted">{tab === "following" ? "追蹤山友之後，他們的貼文會出現在這裡。" : "還沒有貼文。走一段路，再回來留下紀錄。"}</p>
      ) : null}
      {cursor ? (
        <button className="btn" onClick={() => void load(false)}>再看更早的</button>
      ) : null}
    </div>
  );
}

export function PostScreen({ id }: { id: string }) {
  const [post, setPost] = useState<PostCard | null>(null);
  const [replies, setReplies] = useState<PostCard[]>([]);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  async function load() {
    const res = await api<{ post: PostCard; replies: PostCard[] }>(`/api/posts/${id}`);
    setPost(res.post);
    setReplies(res.replies);
  }
  useEffect(() => {
    load().catch((err) => setError(err instanceof Error ? err.message : "讀不到貼文"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  const byParent = new Map<string, PostCard[]>();
  for (const reply of replies) {
    const key = reply.parentId || id;
    byParent.set(key, [...(byParent.get(key) ?? []), reply]);
  }
  function tree(parent: string, depth: number): React.ReactNode {
    return (byParent.get(parent) ?? []).map((reply) => (
      <div key={reply.id} className={depth ? "reply" : ""}>
        <PostView post={reply} />
        {depth < 3 ? tree(reply.id, depth + 1) : null}
      </div>
    ));
  }
  return (
    <div className="stack">
      {error ? <p className="error">{error}</p> : null}
      {post ? <PostView post={post} onChange={setPost} /> : null}
      {tree(post?.id || id, 0)}
      <form
        className="glass pad stack"
        onSubmit={async (event) => {
          event.preventDefault();
          try {
            await api(`/api/posts/${id}/replies`, { method: "POST", body: JSON.stringify({ body: text }) });
            setText("");
            await load();
          } catch (err) {
            setError(err instanceof Error ? err.message : "回覆失敗");
          }
        }}
      >
        <textarea className="field" value={text} onChange={(e) => setText(e.target.value)} placeholder="回覆" />
        <button className="btn sand" type="submit">送出回覆</button>
      </form>
    </div>
  );
}

export function ComposeScreen() {
  const params = useSearchParams();
  const router = useRouter();
  const [text, setText] = useState("");
  const [files, setFiles] = useState<{ id: string; url: string }[]>([]);
  const [group, setGroup] = useState(params.get("group") === "1");
  const [when, setWhen] = useState("");
  const [scenery, setScenery] = useState(false);
  const [verify, setVerify] = useState<VerifyResult | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const placeId = params.get("placeId");
  const hikeId = params.get("hikeId");

  useEffect(() => {
    const handle = window.setTimeout(() => {
      api<VerifyResult & { ok: boolean }>("/api/verify", {
        method: "POST",
        body: JSON.stringify({ body: text, mediaIds: files.map((file) => file.id), placeId }),
      })
        .then((res) => setVerify(res))
        .catch(() => setVerify(null));
    }, 500);
    return () => window.clearTimeout(handle);
  }, [text, files, placeId]);

  async function onFiles(list: FileList | null) {
    if (!list) return;
    setError("");
    const next = [...files];
    for (const file of Array.from(list).slice(0, 10 - next.length)) {
      try {
        const prepared = await preparePhoto(file);
        const form = new FormData();
        form.set("file", prepared.blob, "photo.jpg");
        if (prepared.lat != null) form.set("lat", String(prepared.lat));
        if (prepared.lng != null) form.set("lng", String(prepared.lng));
        if (prepared.takenAt) form.set("takenAt", prepared.takenAt);
        const res = await api<{ media: { id: string; url: string } }>("/api/media", { method: "POST", body: form });
        next.push(res.media);
      } catch (err) {
        setError(err instanceof Error ? err.message : "照片上傳失敗");
      }
    }
    setFiles(next);
  }

  return (
    <form
      className="stack"
      onSubmit={async (event) => {
        event.preventDefault();
        setBusy(true);
        setError("");
        try {
          const res = await api<{ post: PostCard }>("/api/posts", {
            method: "POST",
            body: JSON.stringify({
              body: text,
              mediaIds: files.map((file) => file.id),
              placeId,
              hikeId,
              sceneryOnly: scenery,
              groupHike: group,
              groupPlaceId: placeId,
              groupWhen: when || null,
            }),
          });
          router.push(`/post/${res.post.id}`);
        } catch (err) {
          const reasons = err && typeof err === "object" && "reasons" in err ? (err as { reasons: string[] }).reasons : [];
          setError([err instanceof Error ? err.message : "發布失敗", ...reasons].join(""));
          setScenery(false);
        } finally {
          setBusy(false);
        }
      }}
    >
      <h2>{group ? "揪團" : "發布"}</h2>
      <textarea className="field" value={text} onChange={(e) => setText(e.target.value)} placeholder="你走到了哪裡？" />
      <input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={(e) => void onFiles(e.target.files)} />
      <div className={files.length === 1 ? "photos one" : "photos"}>
        {files.map((file) => (
          <figure key={file.id}><img src={file.url} alt="" className="blur-img ready" /></figure>
        ))}
      </div>
      <label className="row"><input type="checkbox" checked={group} onChange={(e) => setGroup(e.target.checked)} /> 這是揪團</label>
      {group ? <input className="field" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} /> : null}
      {verify ? (
        <div className="banner">
          {verify.verified ? <p>可以標成實地{verify.place ? ` · ${verify.place.name}` : ""}。</p> : null}
          {!verify.verified ? (
            <>
              <p>還沒能標成實地。</p>
              {verify.reasons.map((reason) => <p key={reason} className="tiny">{reason}</p>)}
            </>
          ) : null}
        </div>
      ) : null}
      <label className="row">
        <input type="checkbox" checked={scenery} onChange={(e) => setScenery(e.target.checked)} />
        單純發布風景
      </label>
      <p className="tiny">勾選後只做基本內容檢查，貼文會標成風景，不會有實地徽章。</p>
      {error ? <p className="error">{error}</p> : null}
      <button className="btn sand" disabled={busy} type="submit">{busy ? "送出中" : "發布"}</button>
    </form>
  );
}

export function SearchScreen() {
  const [q, setQ] = useState("");
  const [places, setPlaces] = useState<Place[]>([]);
  const [users, setUsers] = useState<PublicUser[]>([]);
  const [posts, setPosts] = useState<PostCard[]>([]);
  useEffect(() => {
    if (!q.trim()) {
      setPlaces([]);
      setUsers([]);
      setPosts([]);
      return;
    }
    const handle = window.setTimeout(() => {
      api<{ places: Place[]; users: PublicUser[]; posts: PostCard[] }>(`/api/search?q=${encodeURIComponent(q)}`).then((res) => {
        setPlaces(res.places);
        setUsers(res.users);
        setPosts(res.posts);
      }).catch(() => undefined);
    }, 250);
    return () => window.clearTimeout(handle);
  }, [q]);
  return (
    <div className="stack">
      <h2>搜尋</h2>
      <input className="field" value={q} onChange={(e) => setQ(e.target.value)} placeholder="山、人、貼文" />
      {places.map((place) => <Link key={place.id} href={`/mountains/${place.id}`}>{place.name}</Link>)}
      {users.map((user) => <Link key={user.id} href={`/u/${user.id}`}>{user.name}</Link>)}
      {posts.map((post) => <PostView key={post.id} post={post} />)}
    </div>
  );
}

export function NotificationsScreen() {
  const [items, setItems] = useState<Notice[]>([]);
  useEffect(() => {
    api<{ notifications: Notice[] }>("/api/notifications")
      .then(async (res) => {
        setItems(res.notifications);
        await api("/api/notifications/read", { method: "POST", body: "{}" });
      })
      .catch(() => undefined);
  }, []);
  return (
    <div className="stack">
      <h2>通知</h2>
      {!items.length ? <p className="muted">還沒有通知。</p> : null}
      {items.map((item) => (
        <Link key={item.id} href={item.postId ? `/post/${item.postId}` : "/notifications"} className="glass pad" style={{ textDecoration: "none" }}>
          <strong>{item.body}</strong>
          <p className="tiny">{formatWhen(item.createdAt)}</p>
        </Link>
      ))}
    </div>
  );
}

export function ProfileScreen({ id }: { id: string }) {
  const { me } = useMe();
  const [data, setData] = useState<{
    user: PublicUser;
    self: boolean;
    following: boolean;
    friends: boolean;
    blocked: boolean;
    counts: { posts: number; following: number; followers: number; friends: number };
    posts: PostCard[];
  } | null>(null);
  const [error, setError] = useState("");
  const target = id === "me" && me ? me.id : id;
  async function load(userId: string) {
    const res = await api<NonNullable<typeof data>>(`/api/users/${userId}`);
    setData(res);
  }
  useEffect(() => {
    if (id === "me" && !me) return;
    load(target).catch((err) => setError(err instanceof Error ? err.message : "讀不到這個人"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target]);
  if (error) return <p className="error">{error}</p>;
  if (!data) return <p className="muted">讀取中…</p>;
  return (
    <div className="stack">
      <div className="spread">
        <div>
          <h2>{data.user.name}</h2>
          <p className="muted">{data.user.bio || "這個人還沒寫簡介。"}</p>
        </div>
        {data.user.avatarUrl ? <img className="avatar" src={data.user.avatarUrl} alt="" /> : <span className="avatar">{data.user.name.slice(0, 1)}</span>}
      </div>
      <p className="tiny">{data.counts.following} 追蹤 · {data.counts.followers} 粉絲 · {data.counts.friends} 朋友</p>
      {data.friends ? <p className="tiny">你們互相追蹤，是朋友。</p> : null}
      {!data.self ? (
        <div className="row">
          <button className="btn sand" onClick={() => api(`/api/users/${data.user.id}/follow`, { method: data.following ? "DELETE" : "POST" }).then(() => load(data.user.id))}>
            {data.following ? "取消追蹤" : "追蹤"}
          </button>
          <button className="btn" onClick={() => api(`/api/users/${data.user.id}/block`, { method: data.blocked ? "DELETE" : "POST" }).then(() => load(data.user.id))}>
            {data.blocked ? "解除封鎖" : "封鎖"}
          </button>
        </div>
      ) : (
        <Link href="/settings">設定</Link>
      )}
      {data.blocked ? <p>你已封鎖這個人，動態不會再出現。</p> : data.posts.map((post) => <PostView key={post.id} post={post} />)}
    </div>
  );
}
