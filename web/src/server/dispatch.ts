import { del, put } from "@vercel/blob";
import type { InValue } from "@libsql/client";
import {
  analyzeTrack,
  closestDistance,
  haversine,
  maskSegments,
  matchPlace,
  nearestPlace,
  photoTimeFits,
  presenceGaps,
  type TrackPoint,
  type TrackReport,
} from "@/lib/geo";
import { moderateText } from "@/lib/moderate";
import type { Accent, Announcement, HikeDetail, HikeSummary, Me, Place, PostCard, PublicUser, TrackVertex } from "@/lib/types";
import {
  clearCookie,
  issueSession,
  readState,
  requestOrigin,
  sessionCookie,
  signState,
  upsertGoogleUser,
  verifyGoogleIdToken,
} from "./auth";
import { ensureReady, exec, isAdmin, q, requireUser, sha256, tokenFrom, userFromRequest, type Row } from "./db";
import { HttpError, i, json, n, nid, nowIso, readJson, route, s } from "./http";

const ACCENTS = new Set<Accent>(["mist", "sand", "earth", "paper"]);

export async function dispatch(req: Request, path: string[]): Promise<Response> {
  const method = req.method.toUpperCase();
  const url = new URL(req.url);
  if (route(method, path, "GET", "health")) {
    await ensureReady();
    return json({ ok: true, service: "tata", schema: "ready", version: "1.1.0" });
  }

  if (route(method, path, "GET", "auth/google")) return startGoogle(req);
  if (route(method, path, "GET", "auth/callback/google")) return finishGoogle(req, url);
  if (route(method, path, "POST", "auth/google")) return androidGoogle(req);
  if (route(method, path, "POST", "auth/logout")) return logout(req);

  await requireUser(req);

  if (route(method, path, "GET", "me")) return json({ ok: true, ...(await mePayload(await requireUser(req))) });
  if (route(method, path, "PATCH", "me")) return patchMe(req);
  if (route(method, path, "DELETE", "me")) return deleteMe(req);

  if (route(method, path, "GET", "places/nearby")) return nearbyPlaces(url);
  if (route(method, path, "GET", "places")) return listPlaces(url);
  if (route(method, path, "GET", "weather")) return weather(url);
  if (route(method, path, "GET", "leaderboards")) return leaderboards(req, url);
  if (route(method, path, "GET", "suggestions")) return suggestions(req);
  if (route(method, path, "GET", "bookmarks")) return listBookmarks(req);
  if (route(method, path, "POST", "bookmarks")) return addBookmark(req);
  if (route(method, path, "DELETE", "bookmarks")) return removeBookmark(req);
  if (route(method, path, "GET", "stats")) return myStats(req);
  const place = route(method, path, "GET", "places/:id");
  if (place) return getPlace(place.id);

  if (route(method, path, "POST", "hikes")) return startHike(req);
  if (route(method, path, "GET", "hikes")) return listHikes(req);
  const hike = route(method, path, "GET", "hikes/:id");
  if (hike) return getHike(req, hike.id);
  const hikePatch = route(method, path, "PATCH", "hikes/:id");
  if (hikePatch) return patchHike(req, hikePatch.id);
  const hikeCard = route(method, path, "GET", "hikes/:id/card");
  if (hikeCard) return hikeCardSvg(req, hikeCard.id);
  const hikeShare = route(method, path, "POST", "hikes/:id/share");
  if (hikeShare) return shareHike(req, hikeShare.id);
  const shared = route(method, path, "GET", "share/:token");
  if (shared) return publicHike(shared.token);

  if (route(method, path, "POST", "media")) return uploadMedia(req);
  if (route(method, path, "POST", "verify")) return previewVerify(req);
  if (route(method, path, "GET", "feed")) return feed(req, url);
  if (route(method, path, "POST", "posts")) return createPost(req);

  const postGet = route(method, path, "GET", "posts/:id");
  if (postGet) return getPost(req, postGet.id);
  const postDel = route(method, path, "DELETE", "posts/:id");
  if (postDel) return deletePost(req, postDel.id);
  const like = route(method, path, "POST", "posts/:id/like");
  if (like) return setLike(req, like.id, true);
  const unlike = route(method, path, "DELETE", "posts/:id/like");
  if (unlike) return setLike(req, unlike.id, false);
  const repost = route(method, path, "POST", "posts/:id/repost");
  if (repost) return toggleRepost(req, repost.id);
  const replies = route(method, path, "GET", "posts/:id/replies");
  if (replies) return getReplies(req, replies.id);
  const reply = route(method, path, "POST", "posts/:id/replies");
  if (reply) return createReply(req, reply.id);

  const user = route(method, path, "GET", "users/:id");
  if (user) return getUser(req, user.id);
  const follow = route(method, path, "POST", "users/:id/follow");
  if (follow) return setFollow(req, follow.id, true);
  const unfollow = route(method, path, "DELETE", "users/:id/follow");
  if (unfollow) return setFollow(req, unfollow.id, false);
  const block = route(method, path, "POST", "users/:id/block");
  if (block) return setBlock(req, block.id, true);
  const unblock = route(method, path, "DELETE", "users/:id/block");
  if (unblock) return setBlock(req, unblock.id, false);

  if (route(method, path, "GET", "search")) return search(req, url);
  if (route(method, path, "GET", "notifications")) return notifications(req);
  if (route(method, path, "POST", "notifications/read")) return readNotifications(req);
  if (route(method, path, "POST", "reports")) return report(req);
  if (route(method, path, "GET", "announcements")) return announcements(req);
  if (route(method, path, "POST", "announcements")) return createAnnouncement(req);
  const annRead = route(method, path, "POST", "announcements/:id/read");
  if (annRead) return readAnnouncement(req, annRead.id);
  if (route(method, path, "GET", "achievements")) return achievements(req);
  if (route(method, path, "GET", "partners")) return partners(req, url);
  if (route(method, path, "GET", "admin/reports")) return adminReports(req);

  return json({ ok: false, error: "找不到這個路徑。" }, 404);
}

function publicUser(row: Row): PublicUser {
  return {
    id: s(row.id),
    name: s(row.name),
    avatarUrl: row.avatar_url ? s(row.avatar_url) : null,
    bio: s(row.bio),
  };
}

function meFrom(row: Row, unreadNotifications: number, unreadAnnouncements: number): Me {
  const accent = s(row.accent);
  return {
    ...publicUser(row),
    email: s(row.email),
    homeLat: n(row.home_lat),
    homeLng: n(row.home_lng),
    homeRadiusM: i(row.home_radius_m) || 400,
    accent: ACCENTS.has(accent as Accent) ? (accent as Accent) : "mist",
    admin: isAdmin(row),
    unreadNotifications,
    unreadAnnouncements,
  };
}

async function mePayload(user: Row) {
  const notes = await q(`select count(*) c from notifications where user_id = ? and read_at is null`, [s(user.id)]);
  const anns = await q(
    `select count(*) c from announcements a
     where not exists (
       select 1 from announcement_reads r where r.announcement_id = a.id and r.user_id = ?
     )`,
    [s(user.id)],
  );
  return { user: meFrom(user, i(notes[0]?.c), i(anns[0]?.c)) };
}

function placeFromRow(row: Row): Place {
  let aliases: string[] = [];
  try {
    const parsed = JSON.parse(s(row.aliases) || "[]") as unknown;
    if (Array.isArray(parsed)) aliases = parsed.map((item) => String(item));
  } catch {
    aliases = [];
  }
  return {
    id: s(row.id),
    name: s(row.name),
    aliases,
    lat: n(row.lat) ?? 0,
    lng: n(row.lng) ?? 0,
    elevationM: n(row.elevation_m),
    region: s(row.region),
    kind: s(row.kind) === "scenic" ? "scenic" : "mountain",
    summary: s(row.summary),
    sourceTitle: s(row.source_title),
    sourceUrl: s(row.source_url),
    difficulty: difficultyOf(n(row.elevation_m), s(row.kind)),
  };
}

function difficultyOf(elevation: number | null, kind: string): string {
  if (kind === "scenic" && (elevation == null || elevation < 1600)) return "散步";
  if (elevation == null) return "一般";
  if (elevation < 1000) return "入門";
  if (elevation < 2500) return "一般";
  if (elevation < 3300) return "進階";
  return "挑戰";
}

function hikeStatus(value: string): "recording" | "paused" | "completed" {
  if (value === "paused" || value === "completed") return value;
  return "recording";
}

function durationMs(row: Row, now = Date.now()): number {
  const start = Date.parse(s(row.started_at));
  if (Number.isNaN(start)) return 0;
  const end = row.ended_at ? Date.parse(s(row.ended_at)) : now;
  let pause = i(row.pause_ms);
  if (row.paused_at && s(row.status) !== "completed") {
    pause += Math.max(0, now - Date.parse(s(row.paused_at)));
  }
  return Math.max(0, end - start - pause);
}

function hikeSummary(row: Row): HikeSummary {
  const status = s(row.status);
  return {
    id: s(row.id),
    title: s(row.title),
    status: status === "paused" || status === "completed" ? status : "recording",
    startedAt: s(row.started_at),
    endedAt: row.ended_at ? s(row.ended_at) : null,
    distanceM: n(row.distance_m) ?? 0,
    elevationGainM: n(row.elevation_gain_m) ?? 0,
    steps: row.steps == null ? null : i(row.steps),
    stepsEstimated: i(row.steps_estimated) === 1,
    clean: i(row.clean) === 1,
    issue: row.issue ? s(row.issue) : null,
    durationMs: durationMs(row),
  };
}

async function startGoogle(req: Request) {
  const origin = requestOrigin(req);
  if (!process.env.GOOGLE_CLIENT_ID) throw new HttpError(503, "伺服器還沒有設定 GOOGLE_CLIENT_ID。");
  const redirectUri = `${origin}/api/auth/callback/google`;
  const auth = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  auth.searchParams.set("client_id", process.env.GOOGLE_CLIENT_ID);
  auth.searchParams.set("redirect_uri", redirectUri);
  auth.searchParams.set("response_type", "code");
  auth.searchParams.set("scope", "openid email profile");
  auth.searchParams.set("state", signState(origin));
  auth.searchParams.set("prompt", "select_account");
  return Response.redirect(auth.toString(), 302);
}

async function finishGoogle(req: Request, url: URL) {
  const origin = requestOrigin(req);
  const error = url.searchParams.get("error");
  if (error) throw new HttpError(400, "Google 登入已取消。");
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  if (!code || !state) throw new HttpError(400, "登入回應不完整。");
  readState(state, origin);
  if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) {
    throw new HttpError(503, "伺服器還沒有設定 Google OAuth。");
  }
  const redirectUri = `${origin}/api/auth/callback/google`;
  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_CLIENT_ID,
      client_secret: process.env.GOOGLE_CLIENT_SECRET,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
    }),
  });
  const tokenJson = (await tokenRes.json()) as { id_token?: string };
  if (!tokenRes.ok || !tokenJson.id_token) throw new HttpError(401, "無法跟 Google 換取登入憑證。");
  const profile = await verifyGoogleIdToken(tokenJson.id_token);
  const user = await upsertGoogleUser(profile);
  const token = await issueSession(s(user.id));
  return new Response(null, {
    status: 302,
    headers: {
      location: `${origin}/feed`,
      "set-cookie": sessionCookie(token, origin.startsWith("https")),
    },
  });
}

async function androidGoogle(req: Request) {
  const body = await readJson(req);
  const idToken = s(body.idToken || body.id_token);
  if (!idToken) throw new HttpError(400, "缺少 Google ID token。");
  const profile = await verifyGoogleIdToken(idToken);
  const user = await upsertGoogleUser(profile);
  const token = await issueSession(s(user.id));
  const payload = await mePayload(user);
  return json({ ok: true, token, ...payload });
}

async function logout(req: Request) {
  const origin = safeOrigin(req);
  const token = tokenFrom(req);
  if (token) await exec(`delete from sessions where token_hash = ?`, [await sha256(token)]);
  return json({ ok: true }, 200, { "set-cookie": clearCookie(origin.startsWith("https")) });
}

function safeOrigin(req: Request): string {
  try {
    return requestOrigin(req);
  } catch {
    return "http://localhost";
  }
}

async function patchMe(req: Request) {
  const user = await requireUser(req);
  const body = await readJson(req);
  const name = body.name == null ? s(user.name) : s(body.name).trim();
  const bio = body.bio == null ? s(user.bio) : s(body.bio).trim();
  if (name.length < 1 || name.length > 40) throw new HttpError(400, "名字請留在 1 到 40 字。");
  if (bio.length > 280) throw new HttpError(400, "簡介最多 280 字。");
  let accent = s(user.accent) || "mist";
  if (body.accent != null) {
    if (!ACCENTS.has(s(body.accent) as Accent)) throw new HttpError(400, "沒有這個色調。");
    accent = s(body.accent);
  }
  let radius = i(user.home_radius_m) || 400;
  if (body.homeRadiusM != null) {
    radius = Math.round(Number(body.homeRadiusM));
    if (!Number.isFinite(radius) || radius < 100 || radius > 3000) {
      throw new HttpError(400, "住家隱蔽半徑請設在 100 到 3000 公尺。");
    }
  }
  let homeLat = n(user.home_lat);
  let homeLng = n(user.home_lng);
  if ("homeLat" in body || "homeLng" in body) {
    homeLat = body.homeLat == null ? null : Number(body.homeLat);
    homeLng = body.homeLng == null ? null : Number(body.homeLng);
    const bothNull = homeLat == null && homeLng == null;
    const bothOk =
      homeLat != null &&
      homeLng != null &&
      Number.isFinite(homeLat) &&
      Number.isFinite(homeLng) &&
      Math.abs(homeLat) <= 90 &&
      Math.abs(homeLng) <= 180;
    if (!bothNull && !bothOk) throw new HttpError(400, "住家位置需要緯度與經度。");
  }
  await exec(
    `update users set name = ?, bio = ?, accent = ?, home_lat = ?, home_lng = ?, home_radius_m = ? where id = ?`,
    [name, bio, accent, homeLat, homeLng, radius, s(user.id)],
  );
  const fresh = await q(`select * from users where id = ?`, [s(user.id)]);
  return json({ ok: true, ...(await mePayload(fresh[0])) });
}

async function deleteMe(req: Request) {
  const user = await requireUser(req);
  const body = await readJson(req);
  if (s(body.confirm) !== "刪除") throw new HttpError(400, "請輸入「刪除」以確認。");
  const id = s(user.id);
  const media = await q(`select pathname from media where user_id = ?`, [id]);
  if (media.length && process.env.BLOB_READ_WRITE_TOKEN) {
    try {
      await del(
        media.map((row) => s(row.pathname)),
        { token: process.env.BLOB_READ_WRITE_TOKEN },
      );
    } catch (err) {
      console.error("blob delete failed", err);
    }
  }
  const postIds = await q(`select id from posts where user_id = ?`, [id]);
  const ids = postIds.map((row) => s(row.id));
  await exec(`delete from announcement_reads where user_id = ?`, [id]);
  await exec(`delete from notifications where user_id = ? or actor_id = ?`, [id, id]);
  await exec(`delete from reports where reporter_id = ?`, [id]);
  await exec(`delete from blocks where blocker_id = ? or blocked_id = ?`, [id, id]);
  await exec(`delete from follows where follower_id = ? or followee_id = ?`, [id, id]);
  await exec(`delete from likes where user_id = ?`, [id]);
  if (ids.length) {
    const marks = ids.map(() => "?").join(",");
    await exec(`delete from likes where post_id in (${marks})`, ids);
    await exec(`delete from post_media where post_id in (${marks})`, ids);
    await exec(`delete from notifications where post_id in (${marks})`, ids);
  }
  await exec(`delete from post_media where media_id in (select id from media where user_id = ?)`, [id]);
  await exec(`delete from posts where user_id = ?`, [id]);
  await exec(`delete from hike_points where hike_id in (select id from hikes where user_id = ?)`, [id]);
  await exec(`delete from hikes where user_id = ?`, [id]);
  await exec(`delete from media where user_id = ?`, [id]);
  await exec(`delete from sessions where user_id = ?`, [id]);
  await exec(`delete from users where id = ?`, [id]);
  const origin = safeOrigin(req);
  return json({ ok: true }, 200, { "set-cookie": clearCookie(origin.startsWith("https")) });
}

async function listPlaces(url: URL) {
  const qtext = url.searchParams.get("q")?.trim() || "";
  const rows = qtext
    ? await q(
        `select * from places where name like ? or aliases like ? or region like ? order by elevation_m desc`,
        [like(qtext), like(qtext), like(qtext)],
      )
    : await q(`select * from places order by case when kind = 'mountain' then 0 else 1 end, elevation_m desc`);
  return json({ ok: true, places: rows.map(placeFromRow) });
}

async function getPlace(id: string) {
  const rows = await q(`select * from places where id = ?`, [id]);
  if (!rows[0]) throw new HttpError(404, "找不到這個地點。");
  return json({ ok: true, place: placeFromRow(rows[0]) });
}

async function startHike(req: Request) {
  const user = await requireUser(req);
  const body = await readJson(req);
  const title = (s(body.title).trim() || "未命名的紀錄").slice(0, 60);
  const started = body.startedAt ? new Date(s(body.startedAt)) : new Date();
  if (Number.isNaN(started.getTime())) throw new HttpError(400, "開始時間不正確。");
  const id = nid();
  const stamp = nowIso();
  await exec(
    `insert into hikes
      (id, user_id, title, status, started_at, pause_ms, distance_m, elevation_gain_m, steps_estimated, clean, created_at, updated_at)
     values (?, ?, ?, 'recording', ?, 0, 0, 0, 0, 0, ?, ?)`,
    [id, s(user.id), title, started.toISOString(), stamp, stamp],
  );
  const rows = await q(`select * from hikes where id = ?`, [id]);
  return json({ ok: true, hike: await hikeDetail(rows[0], user) });
}

async function listHikes(req: Request) {
  const user = await requireUser(req);
  const rows = await q(`select * from hikes where user_id = ? order by started_at desc limit 100`, [s(user.id)]);
  return json({ ok: true, hikes: rows.map(hikeSummary) });
}

async function ownedHike(userId: string, hikeId: string) {
  const rows = await q(`select * from hikes where id = ? and user_id = ?`, [hikeId, userId]);
  if (!rows[0]) throw new HttpError(404, "找不到這筆紀錄。");
  return rows[0];
}

async function getHike(req: Request, id: string) {
  const user = await requireUser(req);
  const hike = await ownedHike(s(user.id), id);
  return json({ ok: true, hike: await hikeDetail(hike, user) });
}

async function hikeDetail(hike: Row, user: Row): Promise<HikeDetail> {
  const points = await q(
    `select lat, lng, ele, ts, mock from hike_points where hike_id = ? order by ts, id`,
    [s(hike.id)],
  );
  const vertices: TrackVertex[] = points.map((row) => ({
    lat: n(row.lat) ?? 0,
    lng: n(row.lng) ?? 0,
    ele: n(row.ele),
    ts: s(row.ts),
    mock: i(row.mock) === 1,
  }));
  const homeLat = n(user.home_lat);
  const homeLng = n(user.home_lng);
  const home = homeLat != null && homeLng != null ? { lat: homeLat, lng: homeLng } : null;
  const shared = maskSegments(vertices, home, i(user.home_radius_m) || 400).map((segment) =>
    segment.map((point) => ({ lat: point.lat, lng: point.lng, ele: point.ele })),
  );
  const visible = shared.reduce((sum, segment) => sum + segment.length, 0);
  return {
    ...hikeSummary(hike),
    shareToken: hike.share_token ? s(hike.share_token) : null,
    segments: vertices.length ? [vertices] : [],
    sharedSegments: shared,
    masked: visible < vertices.length,
  };
}

function cleanPoints(value: unknown): TrackPoint[] {
  if (!Array.isArray(value)) return [];
  if (value.length > 500) throw new HttpError(400, "一次最多同步 500 個軌跡點。");
  return value.map((item) => {
    if (!item || typeof item !== "object") throw new HttpError(400, "軌跡點格式不正確。");
    const point = item as Record<string, unknown>;
    const lat = Number(point.lat);
    const lng = Number(point.lng);
    const ts = s(point.ts);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
      throw new HttpError(400, "軌跡點座標不正確。");
    }
    if (Number.isNaN(Date.parse(ts))) throw new HttpError(400, "軌跡點缺少時間。");
    const ele = point.ele == null ? null : Number(point.ele);
    const accuracy = point.accuracy == null ? null : Number(point.accuracy);
    return {
      lat,
      lng,
      ele: ele != null && Number.isFinite(ele) ? ele : null,
      accuracy: accuracy != null && Number.isFinite(accuracy) ? accuracy : null,
      ts: new Date(ts).toISOString(),
      mock: point.mock === true || point.mock === 1,
    };
  });
}

async function recomputeHike(hikeId: string) {
  const rows = await q(`select lat, lng, ele, ts, mock from hike_points where hike_id = ? order by ts, id`, [hikeId]);
  const report = analyzeTrack(
    rows.map((row) => ({
      lat: n(row.lat) ?? 0,
      lng: n(row.lng) ?? 0,
      ele: n(row.ele),
      ts: s(row.ts),
      mock: i(row.mock) === 1,
    })),
  );
  const issue = report.reasons.join("") || (report.clean ? null : "這筆紀錄太短，還不能用來驗證實地。");
  await exec(
    `update hikes set distance_m = ?, elevation_gain_m = ?, clean = ?, issue = ?, updated_at = ? where id = ?`,
    [report.distanceM, report.elevationGainM, report.clean ? 1 : 0, issue, nowIso(), hikeId],
  );
}

async function patchHike(req: Request, id: string) {
  const user = await requireUser(req);
  const hike = await ownedHike(s(user.id), id);
  const body = await readJson(req);
  let status = s(hike.status);
  let pauseMs = i(hike.pause_ms);
  let pausedAt = hike.paused_at ? s(hike.paused_at) : null;
  let endedAt = hike.ended_at ? s(hike.ended_at) : null;
  let title = s(hike.title);
  const stamp = nowIso();
  const action = s(body.action);
  if (body.title != null) {
    title = s(body.title).trim().slice(0, 60);
    if (!title) throw new HttpError(400, "請留一個標題。");
  }
  if (action === "pause" && status === "recording") {
    status = "paused";
    pausedAt = stamp;
  } else if (action === "resume" && status === "paused") {
    if (pausedAt) pauseMs += Math.max(0, Date.now() - Date.parse(pausedAt));
    pausedAt = null;
    status = "recording";
  } else if (action === "finish" && status !== "completed") {
    if (status === "paused" && pausedAt) pauseMs += Math.max(0, Date.now() - Date.parse(pausedAt));
    pausedAt = null;
    status = "completed";
    endedAt = stamp;
  }
  let steps = hike.steps == null ? null : i(hike.steps);
  let estimated = i(hike.steps_estimated);
  if (body.steps != null) {
    const value = Math.round(Number(body.steps));
    if (!Number.isFinite(value) || value < 0 || value > 1_000_000) throw new HttpError(400, "步數不合理。");
    steps = value;
    estimated = body.stepsEstimated === true ? 1 : 0;
  }
  const points = cleanPoints(body.points);
  const count = await q(`select count(*) c from hike_points where hike_id = ?`, [id]);
  if (i(count[0]?.c) + points.length > 20000) throw new HttpError(400, "這筆紀錄的軌跡點已經太多。");
  for (const point of points) {
    await exec(
      `insert into hike_points (hike_id, lat, lng, ele, accuracy, ts, mock) values (?, ?, ?, ?, ?, ?, ?)`,
      [id, point.lat, point.lng, point.ele ?? null, point.accuracy ?? null, point.ts || stamp, point.mock ? 1 : 0],
    );
  }
  await exec(
    `update hikes set title = ?, status = ?, pause_ms = ?, paused_at = ?, ended_at = ?, steps = ?, steps_estimated = ?, updated_at = ? where id = ?`,
    [title, status, pauseMs, pausedAt, endedAt, steps, estimated, stamp, id],
  );
  if (points.length || action === "finish") await recomputeHike(id);
  const fresh = await ownedHike(s(user.id), id);
  return json({ ok: true, hike: await hikeDetail(fresh, user) });
}

async function shareHike(req: Request, id: string) {
  const user = await requireUser(req);
  const hike = await ownedHike(s(user.id), id);
  const body = await readJson(req);
  const enabled = body.enabled !== false;
  let token = hike.share_token ? s(hike.share_token) : null;
  if (enabled && !token) token = Buffer.from(crypto.getRandomValues(new Uint8Array(18))).toString("base64url");
  if (!enabled) token = null;
  await exec(`update hikes set share_token = ?, updated_at = ? where id = ?`, [token, nowIso(), id]);
  const fresh = await ownedHike(s(user.id), id);
  return json({ ok: true, hike: await hikeDetail(fresh, user) });
}

export async function sharedHikeData(token: string) {
  const rows = await q(
    `select h.*, u.name as author_name, u.home_lat, u.home_lng, u.home_radius_m
     from hikes h join users u on u.id = h.user_id where h.share_token = ?`,
    [token],
  );
  if (!rows[0]) return null;
  const hike = rows[0];
  const points = await q(`select lat, lng, ele from hike_points where hike_id = ? order by ts, id`, [s(hike.id)]);
  const vertices = points.map((row) => ({ lat: n(row.lat) ?? 0, lng: n(row.lng) ?? 0, ele: n(row.ele) }));
  const homeLat = n(hike.home_lat);
  const homeLng = n(hike.home_lng);
  const home = homeLat != null && homeLng != null ? { lat: homeLat, lng: homeLng } : null;
  const segments = maskSegments(vertices, home, i(hike.home_radius_m) || 400);
  const visible = segments.reduce((sum, segment) => sum + segment.length, 0);
  return {
    title: s(hike.title),
    status: hikeStatus(s(hike.status)),
    startedAt: s(hike.started_at),
    endedAt: hike.ended_at ? s(hike.ended_at) : null,
    distanceM: n(hike.distance_m) ?? 0,
    elevationGainM: n(hike.elevation_gain_m) ?? 0,
    steps: hike.steps == null ? null : i(hike.steps),
    stepsEstimated: i(hike.steps_estimated) === 1,
    authorName: s(hike.author_name),
    segments,
    masked: visible < vertices.length,
    updatedAt: s(hike.updated_at),
    durationMs: durationMs(hike),
  };
}

export async function publicHike(token: string) {
  const hike = await sharedHikeData(token);
  if (!hike) throw new HttpError(404, "這條分享連結已經關閉。");
  return json({ ok: true, hike });
}

function imageKind(buf: Buffer): { type: string; ext: string } | null {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8) return { type: "image/jpeg", ext: "jpg" };
  if (buf.length > 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return { type: "image/png", ext: "png" };
  }
  if (buf.length > 12 && buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") {
    return { type: "image/webp", ext: "webp" };
  }
  return null;
}

async function uploadMedia(req: Request) {
  const user = await requireUser(req);
  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    throw new HttpError(503, "伺服器還沒有設定 BLOB_READ_WRITE_TOKEN，照片無法上傳。");
  }
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) throw new HttpError(400, "缺少照片。");
  if (file.size > 4_500_000) throw new HttpError(400, "照片太大。請先在裝置上壓縮。");
  const name = file.name.toLowerCase();
  if (/\.(mp4|mov|webm|mkv|avi|m4v)$/.test(name)) throw new HttpError(400, "踏踏不接受影片，只接受照片。");
  const bytes = Buffer.from(await file.arrayBuffer());
  const kind = imageKind(bytes);
  if (!kind) throw new HttpError(400, "只接受 JPEG、PNG 或 WebP 照片。");
  const lat = form.get("lat") == null || form.get("lat") === "" ? null : Number(form.get("lat"));
  const lng = form.get("lng") == null || form.get("lng") === "" ? null : Number(form.get("lng"));
  const gps =
    lat != null && lng != null && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180
      ? { lat, lng }
      : { lat: null, lng: null };
  let takenAt: string | null = null;
  const rawTaken = form.get("takenAt");
  if (typeof rawTaken === "string" && rawTaken) {
    const parsed = new Date(rawTaken);
    if (!Number.isNaN(parsed.getTime())) takenAt = parsed.toISOString();
  }
  const id = nid();
  const pathname = `tata/${s(user.id)}/${id}.${kind.ext}`;
  const blob = await put(pathname, bytes, {
    access: "public",
    token: process.env.BLOB_READ_WRITE_TOKEN,
    contentType: kind.type,
    addRandomSuffix: false,
  });
  await exec(
    `insert into media (id, user_id, url, pathname, lat, lng, taken_at, created_at) values (?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, s(user.id), blob.url, blob.pathname, gps.lat, gps.lng, takenAt, nowIso()],
  );
  return json({ ok: true, media: { id, url: blob.url, lat: gps.lat, lng: gps.lng, takenAt } });
}

async function allPlaces() {
  return (await q(`select * from places`)).map(placeFromRow);
}

async function guessPlace(imageUrl: string, list: Place[]): Promise<Place | null> {
  const endpoint = process.env.AI_LANDMARK_URL;
  if (!endpoint) return null;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(endpoint, {
      method: "POST",
      signal: ctrl.signal,
      headers: {
        "content-type": "application/json",
        ...(process.env.AI_LANDMARK_TOKEN ? { authorization: `Bearer ${process.env.AI_LANDMARK_TOKEN}` } : {}),
      },
      body: JSON.stringify({ imageUrl }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { name?: string; lat?: number; lng?: number };
    if (data.name) {
      const named = matchPlace(data.name, list);
      if (named) return named;
    }
    if (typeof data.lat === "number" && typeof data.lng === "number") return nearestPlace(data.lat, data.lng, list, 2000);
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

type OwnedMedia = { id: string; url: string; lat: number | null; lng: number | null; takenAt: string | null };

async function ownedMedia(userId: string, ids: string[]): Promise<OwnedMedia[]> {
  if (!ids.length) return [];
  if (ids.length > 10) throw new HttpError(400, "一則貼文最多 10 張照片。");
  const marks = ids.map(() => "?").join(",");
  const rows = await q(`select * from media where user_id = ? and id in (${marks})`, [userId, ...ids]);
  const byId = new Map(rows.map((row) => [s(row.id), row]));
  return ids.filter((id) => byId.has(id)).map((id) => {
    const row = byId.get(id)!;
    return { id, url: s(row.url), lat: n(row.lat), lng: n(row.lng), takenAt: row.taken_at ? s(row.taken_at) : null };
  });
}

async function evaluate(userId: string, text: string, placeId: string | null, media: OwnedMedia[]) {
  const places = await allPlaces();
  let place: Place | null = placeId ? places.find((item) => item.id === placeId) ?? null : null;
  const named = matchPlace(text, places);
  const gps = media.find((item) => item.lat != null && item.lng != null);
  const near = gps && gps.lat != null && gps.lng != null ? nearestPlace(gps.lat, gps.lng, places, 2000) : null;
  if (!place) {
    if (named && near && named.id !== near.id && gps && haversine(near, { lat: gps.lat!, lng: gps.lng! }) <= 800) place = near;
    else if (named) place = named;
    else if (near) place = near;
    else if (media[0]?.url) place = await guessPlace(media[0].url, places);
  }
  if (!place) {
    return {
      verified: false,
      place: null,
      hikeId: null,
      reasons: ["無法從文字或照片判斷你在哪個地點。可以改選一座山，或勾選「單純發布風景」。"],
    };
  }
  const support = await supportingHike(userId, place, media.map((item) => item.takenAt));
  return {
    verified: support.reasons.length === 0,
    place: { id: place.id, name: place.name },
    hikeId: support.hikeId,
    reasons: support.reasons,
  };
}

async function supportingHike(userId: string, place: Place, photoTimes: (string | null)[]) {
  const any = await q(`select count(*) c from hikes where user_id = ?`, [userId]);
  if (i(any[0]?.c) === 0) {
    return { hikeId: null, reasons: ["你還沒有紀錄。先走一段，並讓軌跡經過這個地點。"] };
  }
  const pad = 0.008;
  const rows = await q(
    `select h.id as hike_id, h.started_at, h.ended_at, h.pause_ms, h.paused_at, h.status, h.distance_m,
            (select count(*) from hike_points c where c.hike_id = h.id) as point_count,
            hp.lat as plat, hp.lng as plng
     from hike_points hp
     join hikes h on h.id = hp.hike_id
     where h.user_id = ? and h.clean = 1
       and hp.lat between ? and ? and hp.lng between ? and ?`,
    [userId, place.lat - pad, place.lat + pad, place.lng - pad, place.lng + pad],
  );
  if (!rows.length) return { hikeId: null, reasons: [`你的紀錄沒有經過${place.name} 500 公尺內。`] };
  const groups = new Map<string, { row: Row; points: { lat: number; lng: number }[] }>();
  for (const row of rows) {
    const id = s(row.hike_id);
    const group = groups.get(id) ?? { row, points: [] };
    group.points.push({ lat: n(row.plat) ?? 0, lng: n(row.plng) ?? 0 });
    groups.set(id, group);
  }
  let best: { hikeId: string; reasons: string[] } | null = null;
  for (const [hikeId, group] of groups) {
    const closest = closestDistance(group.points, place.lat, place.lng);
    const report: TrackReport = {
      distanceM: n(group.row.distance_m) ?? 0,
      elevationGainM: 0,
      durationMs: durationMs(group.row),
      pointCount: i(group.row.point_count),
      clean: true,
      reasons: [],
    };
    const reasons = presenceGaps(report, closest);
    const times = photoTimes.filter((item): item is string => Boolean(item));
    if (
      times.length &&
      !times.some((taken) => photoTimeFits(taken, s(group.row.started_at), group.row.ended_at ? s(group.row.ended_at) : null))
    ) {
      reasons.push("照片的拍攝時間和這筆紀錄差太遠。");
    }
    if (!best || reasons.length < best.reasons.length) best = { hikeId, reasons };
    if (reasons.length === 0) return { hikeId, reasons };
  }
  return best ?? { hikeId: null, reasons: [`你的紀錄沒有經過${place.name} 500 公尺內。`] };
}

async function previewVerify(req: Request) {
  const user = await requireUser(req);
  const body = await readJson(req);
  const media = await ownedMedia(s(user.id), stringList(body.mediaIds));
  const result = await evaluate(s(user.id), s(body.body), body.placeId ? s(body.placeId) : null, media);
  return json({ ok: true, ...result, canPostScenery: true });
}

function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => s(item)).filter(Boolean);
}

async function createPost(req: Request) {
  const user = await requireUser(req);
  const body = await readJson(req);
  if (body.repostOf) return toggleRepost(req, s(body.repostOf), body);
  if (body.parentId) return createReply(req, s(body.parentId), body);
  const text = s(body.body).trim();
  const mediaIds = stringList(body.mediaIds);
  const media = await ownedMedia(s(user.id), mediaIds);
  if (media.length > 10) throw new HttpError(400, "一則貼文最多 10 張照片。");
  const moderation = moderateText(text, media.length);
  if (!moderation.ok) throw new HttpError(400, moderation.reason || "內容無法發布。");
  await assertMediaFree(media.map((item) => item.id));
  const scenery = body.sceneryOnly === true;
  const group = body.groupHike === true;
  const result = await evaluate(s(user.id), text, body.placeId ? s(body.placeId) : body.groupPlaceId ? s(body.groupPlaceId) : null, media);
  if (!result.verified && !scenery && !group) {
    throw new HttpError(409, "這則貼文還沒通過實地驗證。", {
      reasons: result.reasons,
      place: result.place,
      verified: false,
      canPostScenery: true,
    });
  }
  const id = nid();
  const verified = result.verified && !scenery ? 1 : 0;
  const note = verified ? null : result.reasons.join("");
  const groupPlace = group ? (body.groupPlaceId ? s(body.groupPlaceId) : result.place?.id ?? null) : null;
  let groupWhen: string | null = null;
  if (group && body.groupWhen) {
    const when = new Date(s(body.groupWhen));
    if (Number.isNaN(when.getTime())) throw new HttpError(400, "揪團時間不正確。");
    groupWhen = when.toISOString();
  }
  await exec(
    `insert into posts
      (id, user_id, body, place_id, hike_id, verified, scenery_only, verify_note, group_hike, group_place_id, group_when, created_at)
     values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      s(user.id),
      text,
      result.place?.id ?? null,
      verified ? result.hikeId : null,
      verified,
      scenery ? 1 : 0,
      note,
      group ? 1 : 0,
      groupPlace,
      groupWhen,
      nowIso(),
    ],
  );
  await attachMedia(id, media.map((item) => item.id));
  const cards = await loadPosts([id], s(user.id));
  return json({ ok: true, post: cards[0] });
}

async function assertMediaFree(ids: string[]) {
  if (!ids.length) return;
  const marks = ids.map(() => "?").join(",");
  const used = await q(`select media_id from post_media where media_id in (${marks})`, ids);
  if (used.length) throw new HttpError(400, "有照片已經用在別則貼文。");
}

async function attachMedia(postId: string, ids: string[]) {
  for (let index = 0; index < ids.length; index++) {
    await exec(`insert into post_media (post_id, media_id, sort) values (?, ?, ?)`, [postId, ids[index], index]);
  }
}

async function createReply(req: Request, parentId: string, parsed?: Record<string, unknown>) {
  const user = await requireUser(req);
  const body = parsed ?? (await readJson(req));
  const parentRows = await q(`select * from posts where id = ? and deleted_at is null`, [parentId]);
  if (!parentRows[0]) throw new HttpError(404, "找不到要回覆的貼文。");
  await assertVisible(s(user.id), s(parentRows[0].user_id));
  const text = s(body.body).trim();
  const media = await ownedMedia(s(user.id), stringList(body.mediaIds));
  if (media.length > 4) throw new HttpError(400, "回覆最多 4 張照片。");
  const moderation = moderateText(text, media.length);
  if (!moderation.ok) throw new HttpError(400, moderation.reason || "內容無法發布。");
  await assertMediaFree(media.map((item) => item.id));
  const id = nid();
  const threadId = parentRows[0].thread_id ? s(parentRows[0].thread_id) : s(parentRows[0].id);
  await exec(
    `insert into posts (id, user_id, body, parent_id, thread_id, created_at) values (?, ?, ?, ?, ?, ?)`,
    [id, s(user.id), text, parentId, threadId, nowIso()],
  );
  await attachMedia(id, media.map((item) => item.id));
  const author = await q(`select name from users where id = ?`, [s(user.id)]);
  await notify(s(parentRows[0].user_id), s(user.id), "reply", `${s(author[0]?.name)} 回覆了你`, threadId);
  const cards = await loadPosts([id], s(user.id));
  return json({ ok: true, post: cards[0] });
}

async function toggleRepost(req: Request, postId: string, parsed?: Record<string, unknown>) {
  const user = await requireUser(req);
  if (parsed) {
    /* body already consumed by caller */
  }
  const original = await q(`select * from posts where id = ? and deleted_at is null and parent_id is null`, [postId]);
  if (!original[0]) throw new HttpError(404, "找不到要轉發的貼文。");
  await assertVisible(s(user.id), s(original[0].user_id));
  const existing = await q(
    `select id from posts where user_id = ? and repost_of = ? and deleted_at is null`,
    [s(user.id), postId],
  );
  if (existing[0]) {
    await exec(`update posts set deleted_at = ? where id = ?`, [nowIso(), s(existing[0].id)]);
    return json({ ok: true, reposted: false });
  }
  const id = nid();
  await exec(
    `insert into posts (id, user_id, body, repost_of, created_at) values (?, ?, '', ?, ?)`,
    [id, s(user.id), postId, nowIso()],
  );
  const author = await q(`select name from users where id = ?`, [s(user.id)]);
  await notify(s(original[0].user_id), s(user.id), "repost", `${s(author[0]?.name)} 轉發了你的貼文`, postId);
  const cards = await loadPosts([id], s(user.id));
  return json({ ok: true, reposted: true, post: cards[0] });
}

async function notify(userId: string, actorId: string, kind: string, body: string, postId: string | null) {
  if (!userId || userId === actorId) return;
  const blocked = await q(
    `select 1 as x from blocks where (blocker_id = ? and blocked_id = ?) or (blocker_id = ? and blocked_id = ?) limit 1`,
    [userId, actorId, actorId, userId],
  );
  if (blocked.length) return;
  await exec(
    `insert into notifications (id, user_id, kind, actor_id, post_id, body, created_at) values (?, ?, ?, ?, ?, ?, ?)`,
    [nid(), userId, kind, actorId, postId, body, nowIso()],
  );
}

function blockSql(viewerId: string | null): { sql: string; args: InValue[] } {
  if (!viewerId) return { sql: "", args: [] };
  return {
    sql: ` and p.user_id not in (select blocked_id from blocks where blocker_id = ?)
           and p.user_id not in (select blocker_id from blocks where blocked_id = ?)`,
    args: [viewerId, viewerId],
  };
}

async function assertVisible(viewerId: string, authorId: string) {
  if (viewerId === authorId) return;
  const rows = await q(
    `select 1 as x from blocks where (blocker_id = ? and blocked_id = ?) or (blocker_id = ? and blocked_id = ?) limit 1`,
    [viewerId, authorId, authorId, viewerId],
  );
  if (rows.length) throw new HttpError(404, "找不到內容。");
}

async function loadPosts(ids: string[], viewer: string | null, depth = 0): Promise<PostCard[]> {
  const unique = [...new Set(ids)].filter(Boolean);
  if (!unique.length) return [];
  const marks = unique.map(() => "?").join(",");
  const rows = await q(`select * from posts where id in (${marks}) and deleted_at is null`, unique);
  const byId = new Map(rows.map((row) => [s(row.id), row]));
  const ordered = unique.map((id) => byId.get(id)).filter((row): row is Row => Boolean(row));
  if (!ordered.length) return [];
  const authorIds = [...new Set(ordered.map((row) => s(row.user_id)))];
  const authors = new Map<string, PublicUser>();
  if (authorIds.length) {
    const people = await q(
      `select * from users where id in (${authorIds.map(() => "?").join(",")})`,
      authorIds,
    );
    for (const person of people) authors.set(s(person.id), publicUser(person));
  }
  const postIds = ordered.map((row) => s(row.id));
  const postMarks = postIds.map(() => "?").join(",");
  const mediaRows = await q(
    `select pm.post_id, pm.sort, m.id, m.url from post_media pm
     join media m on m.id = pm.media_id where pm.post_id in (${postMarks}) order by pm.sort`,
    postIds,
  );
  const likeRows = await q(
    `select post_id, count(*) c from likes where post_id in (${postMarks}) group by post_id`,
    postIds,
  );
  const replyRows = await q(
    `select thread_id, count(*) c from posts where thread_id in (${postMarks}) and deleted_at is null group by thread_id`,
    postIds,
  );
  const repostRows = await q(
    `select repost_of, count(*) c from posts where repost_of in (${postMarks}) and deleted_at is null group by repost_of`,
    postIds,
  );
  const liked = new Set<string>();
  const reposted = new Set<string>();
  if (viewer) {
    const mine = await q(`select post_id from likes where user_id = ? and post_id in (${postMarks})`, [viewer, ...postIds]);
    mine.forEach((row) => liked.add(s(row.post_id)));
    const mineReposts = await q(
      `select repost_of from posts where user_id = ? and repost_of in (${postMarks}) and deleted_at is null`,
      [viewer, ...postIds],
    );
    mineReposts.forEach((row) => reposted.add(s(row.repost_of)));
  }
  const placeIds = [...new Set(ordered.flatMap((row) => [s(row.place_id), s(row.group_place_id)]).filter(Boolean))];
  const placeMap = new Map<string, Place>();
  if (placeIds.length) {
    const placeRows = await q(`select * from places where id in (${placeIds.map(() => "?").join(",")})`, placeIds);
    for (const row of placeRows) placeMap.set(s(row.id), placeFromRow(row));
  }
  const repostIds = depth === 0 ? ordered.map((row) => s(row.repost_of)).filter(Boolean) : [];
  const repostCards = await loadPosts(repostIds, viewer, 1);
  const repostMap = new Map(repostCards.map((card) => [card.id, { ...card, repostOf: null }]));
  const photos = new Map<string, { id: string; url: string }[]>();
  for (const row of mediaRows) {
    const list = photos.get(s(row.post_id)) ?? [];
    list.push({ id: s(row.id), url: s(row.url) });
    photos.set(s(row.post_id), list);
  }
  const countOf = (list: Row[], key: string) => {
    const map = new Map<string, number>();
    for (const row of list) map.set(s(row[key]), i(row.c));
    return map;
  };
  const likes = countOf(likeRows, "post_id");
  const replies = countOf(replyRows, "thread_id");
  const reposts = countOf(repostRows, "repost_of");
  return ordered.map((row) => {
    const id = s(row.id);
    const place = placeMap.get(s(row.place_id));
    const groupPlace = placeMap.get(s(row.group_place_id));
    return {
      id,
      body: s(row.body),
      createdAt: s(row.created_at),
      author: authors.get(s(row.user_id)) ?? { id: s(row.user_id), name: "山友", avatarUrl: null, bio: "" },
      photos: photos.get(id) ?? [],
      place: place ? { id: place.id, name: place.name, kind: place.kind } : null,
      verified: i(row.verified) === 1,
      sceneryOnly: i(row.scenery_only) === 1,
      verifyNote: row.verify_note ? s(row.verify_note) : null,
      likeCount: likes.get(id) ?? 0,
      replyCount: replies.get(id) ?? 0,
      repostCount: reposts.get(id) ?? 0,
      liked: liked.has(id),
      reposted: reposted.has(id),
      repostOf: row.repost_of ? repostMap.get(s(row.repost_of)) ?? null : null,
      groupHike: i(row.group_hike) === 1,
      groupWhen: row.group_when ? s(row.group_when) : null,
      groupPlace: groupPlace ? { id: groupPlace.id, name: groupPlace.name } : null,
      parentId: row.parent_id ? s(row.parent_id) : null,
      threadId: row.thread_id ? s(row.thread_id) : null,
    };
  });
}

async function feed(req: Request, url: URL) {
  const user = await requireUser(req);
  const tab = url.searchParams.get("tab") === "following" ? "following" : "all";
  const limit = Math.min(30, Math.max(5, Number(url.searchParams.get("limit")) || 15));
  const args: InValue[] = [];
  let sql = `select p.id, p.created_at from posts p where p.deleted_at is null and p.parent_id is null`;
  if (tab === "following") {
    sql += ` and (p.user_id = ? or p.user_id in (select followee_id from follows where follower_id = ?))`;
    args.push(s(user.id), s(user.id));
  }
  const blocked = blockSql(s(user.id));
  sql += blocked.sql;
  args.push(...blocked.args);
  const cursor = url.searchParams.get("cursor") || "";
  const sep = cursor.lastIndexOf("|");
  if (sep > 0) {
    sql += ` and (p.created_at < ? or (p.created_at = ? and p.id < ?))`;
    args.push(cursor.slice(0, sep), cursor.slice(0, sep), cursor.slice(sep + 1));
  }
  sql += ` order by p.created_at desc, p.id desc limit ?`;
  args.push(limit + 1);
  const ids = await q(sql, args);
  const page = ids.slice(0, limit);
  const posts = await loadPosts(page.map((row) => s(row.id)), s(user.id));
  const last = page.at(-1);
  const nextCursor = ids.length > limit && last ? `${s(last.created_at)}|${s(last.id)}` : null;
  const ann = await announcementList(s(user.id));
  return json({
    ok: true,
    tab,
    announcements: cursor ? [] : ann.filter((item) => item.pinned).slice(0, 3),
    posts,
    nextCursor,
  });
}

async function getPost(req: Request, id: string) {
  const user = await userFromRequest(req);
  const rows = await q(`select * from posts where id = ? and deleted_at is null`, [id]);
  if (!rows[0]) throw new HttpError(404, "找不到這則貼文。");
  if (user) await assertVisible(s(user.id), s(rows[0].user_id));
  const cards = await loadPosts([id], user ? s(user.id) : null);
  const thread = rows[0].thread_id ? s(rows[0].thread_id) : s(rows[0].id);
  const replyIds = await q(
    `select id from posts where thread_id = ? and deleted_at is null order by created_at`,
    [rows[0].parent_id ? s(rows[0].thread_id) : thread],
  );
  const replies = await loadPosts(replyIds.map((row) => s(row.id)), user ? s(user.id) : null);
  return json({ ok: true, post: cards[0], replies });
}

async function getReplies(req: Request, id: string) {
  const payload = await getPost(req, id);
  return payload;
}

async function deletePost(req: Request, id: string) {
  const user = await requireUser(req);
  const rows = await q(`select * from posts where id = ? and deleted_at is null`, [id]);
  if (!rows[0] || s(rows[0].user_id) !== s(user.id)) throw new HttpError(404, "找不到這則貼文。");
  const stamp = nowIso();
  await exec(`update posts set deleted_at = ? where id = ? or thread_id = ?`, [stamp, id, id]);
  return json({ ok: true });
}

async function setLike(req: Request, id: string, on: boolean) {
  const user = await requireUser(req);
  const rows = await q(`select * from posts where id = ? and deleted_at is null`, [id]);
  if (!rows[0]) throw new HttpError(404, "找不到這則貼文。");
  await assertVisible(s(user.id), s(rows[0].user_id));
  if (on) {
    await exec(`insert into likes (user_id, post_id, created_at) values (?, ?, ?) on conflict do nothing`, [
      s(user.id),
      id,
      nowIso(),
    ]);
    const author = await q(`select name from users where id = ?`, [s(user.id)]);
    await notify(s(rows[0].user_id), s(user.id), "like", `${s(author[0]?.name)} 喜歡你的貼文`, id);
  } else {
    await exec(`delete from likes where user_id = ? and post_id = ?`, [s(user.id), id]);
  }
  const cards = await loadPosts([id], s(user.id));
  return json({ ok: true, post: cards[0] });
}

async function getUser(req: Request, id: string) {
  const viewer = await userFromRequest(req);
  const rows = await q(`select * from users where id = ?`, [id]);
  if (!rows[0]) throw new HttpError(404, "找不到這個人。");
  const viewerId = viewer ? s(viewer.id) : null;
  if (viewerId && viewerId !== id) {
    const hidden = await q(`select 1 as x from blocks where blocker_id = ? and blocked_id = ?`, [id, viewerId]);
    if (hidden.length) throw new HttpError(404, "找不到這個人。");
  }
  const blocked = viewerId
    ? (await q(`select 1 as x from blocks where blocker_id = ? and blocked_id = ?`, [viewerId, id])).length > 0
    : false;
  const following = viewerId
    ? (await q(`select 1 as x from follows where follower_id = ? and followee_id = ?`, [viewerId, id])).length > 0
    : false;
  const followedBy = viewerId
    ? (await q(`select 1 as x from follows where follower_id = ? and followee_id = ?`, [id, viewerId])).length > 0
    : false;
  const counts = await socialCounts(id);
  let posts: PostCard[] = [];
  if (!blocked) {
    const ids = await q(
      `select id from posts where user_id = ? and deleted_at is null and parent_id is null order by created_at desc limit 30`,
      [id],
    );
    posts = await loadPosts(ids.map((row) => s(row.id)), viewerId);
  }
  return json({
    ok: true,
    user: publicUser(rows[0]),
    self: viewerId === id,
    following,
    followedBy,
    friends: following && followedBy,
    blocked,
    counts,
    posts,
  });
}

async function socialCounts(userId: string) {
  const posts = await q(
    `select count(*) c from posts where user_id = ? and deleted_at is null and parent_id is null`,
    [userId],
  );
  const following = await q(`select count(*) c from follows where follower_id = ?`, [userId]);
  const followers = await q(`select count(*) c from follows where followee_id = ?`, [userId]);
  const friends = await q(
    `select count(*) c from follows a
     join follows b on b.follower_id = a.followee_id and b.followee_id = a.follower_id
     where a.follower_id = ?`,
    [userId],
  );
  return {
    posts: i(posts[0]?.c),
    following: i(following[0]?.c),
    followers: i(followers[0]?.c),
    friends: i(friends[0]?.c),
  };
}

async function setFollow(req: Request, id: string, on: boolean) {
  const user = await requireUser(req);
  if (s(user.id) === id) throw new HttpError(400, "不能追蹤自己。");
  const target = await q(`select id from users where id = ?`, [id]);
  if (!target[0]) throw new HttpError(404, "找不到這個人。");
  await assertVisible(s(user.id), id);
  if (on) {
    await exec(`insert into follows (follower_id, followee_id, created_at) values (?, ?, ?) on conflict do nothing`, [
      s(user.id),
      id,
      nowIso(),
    ]);
    await notify(id, s(user.id), "follow", `${s(user.name)} 開始追蹤你`, null);
  } else {
    await exec(`delete from follows where follower_id = ? and followee_id = ?`, [s(user.id), id]);
  }
  return getUser(req, id);
}

async function setBlock(req: Request, id: string, on: boolean) {
  const user = await requireUser(req);
  if (s(user.id) === id) throw new HttpError(400, "不能封鎖自己。");
  const target = await q(`select id from users where id = ?`, [id]);
  if (!target[0]) throw new HttpError(404, "找不到這個人。");
  if (on) {
    await exec(`insert into blocks (blocker_id, blocked_id, created_at) values (?, ?, ?) on conflict do nothing`, [
      s(user.id),
      id,
      nowIso(),
    ]);
    await exec(
      `delete from follows where (follower_id = ? and followee_id = ?) or (follower_id = ? and followee_id = ?)`,
      [s(user.id), id, id, s(user.id)],
    );
  } else {
    await exec(`delete from blocks where blocker_id = ? and blocked_id = ?`, [s(user.id), id]);
  }
  return getUser(req, id);
}

function like(text: string) {
  return `%${text.replace(/[\\%_]/g, "").slice(0, 40)}%`;
}

async function search(req: Request, url: URL) {
  const user = await userFromRequest(req);
  const qtext = (url.searchParams.get("q") || "").trim();
  if (qtext.length < 1) return json({ ok: true, places: [], users: [], posts: [] });
  const pattern = like(qtext);
  const places = (await q(`select * from places where name like ? or aliases like ? limit 20`, [pattern, pattern])).map(placeFromRow);
  const blocked = blockSql(user ? s(user.id) : null);
  const users = (
    await q(`select * from users where name like ? limit 20`, [pattern])
  )
    .filter((row) => {
      if (!user) return true;
      return true;
    })
    .map(publicUser);
  const visibleUsers = [];
  for (const person of users) {
    if (!user || person.id === s(user.id)) {
      visibleUsers.push(person);
      continue;
    }
    const hidden = await q(
      `select 1 as x from blocks where (blocker_id = ? and blocked_id = ?) or (blocker_id = ? and blocked_id = ?) limit 1`,
      [s(user.id), person.id, person.id, s(user.id)],
    );
    if (!hidden.length) visibleUsers.push(person);
  }
  const postRows = await q(
    `select p.id from posts p where p.deleted_at is null and p.parent_id is null and p.body like ? ${blocked.sql} order by p.created_at desc limit 20`,
    [pattern, ...blocked.args],
  );
  const posts = await loadPosts(postRows.map((row) => s(row.id)), user ? s(user.id) : null);
  return json({ ok: true, places, users: visibleUsers.slice(0, 20), posts });
}

async function notifications(req: Request) {
  const user = await requireUser(req);
  const rows = await q(
    `select n.*, u.name, u.avatar_url, u.bio, u.id as actor_user_id
     from notifications n
     left join users u on u.id = n.actor_id
     where n.user_id = ? order by n.created_at desc limit 80`,
    [s(user.id)],
  );
  return json({
    ok: true,
    notifications: rows.map((row) => ({
      id: s(row.id),
      kind: s(row.kind),
      body: s(row.body),
      postId: row.post_id ? s(row.post_id) : null,
      actor: row.actor_user_id
        ? { id: s(row.actor_user_id), name: s(row.name), avatarUrl: row.avatar_url ? s(row.avatar_url) : null, bio: s(row.bio) }
        : null,
      readAt: row.read_at ? s(row.read_at) : null,
      createdAt: s(row.created_at),
    })),
  });
}

async function readNotifications(req: Request) {
  const user = await requireUser(req);
  const body = await readJson(req);
  const ids = stringList(body.ids);
  const stamp = nowIso();
  if (!ids.length) {
    await exec(`update notifications set read_at = ? where user_id = ? and read_at is null`, [stamp, s(user.id)]);
  } else {
    const marks = ids.map(() => "?").join(",");
    await exec(`update notifications set read_at = ? where user_id = ? and id in (${marks})`, [stamp, s(user.id), ...ids]);
  }
  return json({ ok: true });
}

async function report(req: Request) {
  const user = await requireUser(req);
  const body = await readJson(req);
  const targetType = s(body.targetType);
  const targetId = s(body.targetId);
  const reason = s(body.reason).trim();
  if (targetType !== "post" && targetType !== "user") throw new HttpError(400, "檢舉目標不正確。");
  if (reason.length < 2 || reason.length > 500) throw new HttpError(400, "請用 2 到 500 字說明原因。");
  await exec(
    `insert into reports (id, reporter_id, target_type, target_id, reason, created_at) values (?, ?, ?, ?, ?, ?)`,
    [nid(), s(user.id), targetType, targetId, reason, nowIso()],
  );
  return json({ ok: true });
}

async function announcementList(userId: string | null): Promise<Announcement[]> {
  const rows = await q(`select a.*, u.name as author_name from announcements a left join users u on u.id = a.author_id order by a.pinned desc, a.created_at desc limit 50`);
  let read = new Set<string>();
  if (userId && rows.length) {
    const marks = rows.map(() => "?").join(",");
    const reads = await q(
      `select announcement_id from announcement_reads where user_id = ? and announcement_id in (${marks})`,
      [userId, ...rows.map((row) => s(row.id))],
    );
    read = new Set(reads.map((row) => s(row.announcement_id)));
  }
  return rows.map((row) => ({
    id: s(row.id),
    title: s(row.title),
    body: s(row.body),
    pinned: i(row.pinned) === 1,
    createdAt: s(row.created_at),
    read: read.has(s(row.id)),
    authorName: row.author_name ? s(row.author_name) : "踏踏",
  }));
}

async function announcements(req: Request) {
  const user = await userFromRequest(req);
  return json({ ok: true, announcements: await announcementList(user ? s(user.id) : null), admin: user ? isAdmin(user) : false });
}

async function createAnnouncement(req: Request) {
  const user = await requireUser(req);
  if (!isAdmin(user)) throw new HttpError(403, "只有管理員可以發布公告。");
  const body = await readJson(req);
  const title = s(body.title).trim();
  const text = s(body.body).trim();
  if (title.length < 1 || title.length > 80) throw new HttpError(400, "公告標題請留在 80 字以內。");
  if (text.length < 1 || text.length > 4000) throw new HttpError(400, "公告內容請留在 4000 字以內。");
  const id = nid();
  await exec(
    `insert into announcements (id, author_id, title, body, pinned, created_at) values (?, ?, ?, ?, ?, ?)`,
    [id, s(user.id), title, text, body.pinned === false ? 0 : 1, nowIso()],
  );
  return json({ ok: true, announcements: await announcementList(s(user.id)) });
}

async function readAnnouncement(req: Request, id: string) {
  const user = await requireUser(req);
  const rows = await q(`select id from announcements where id = ?`, [id]);
  if (!rows[0]) throw new HttpError(404, "找不到這則公告。");
  await exec(
    `insert into announcement_reads (user_id, announcement_id, read_at) values (?, ?, ?)
     on conflict do update set read_at = excluded.read_at`,
    [s(user.id), id, nowIso()],
  );
  return json({ ok: true });
}

async function achievements(req: Request) {
  const user = await requireUser(req);
  const sums = await q(
    `select coalesce(sum(distance_m), 0) distance, coalesce(sum(elevation_gain_m), 0) elevation, count(*) hikes
     from hikes where user_id = ? and status = 'completed' and clean = 1`,
    [s(user.id)],
  );
  const distance = n(sums[0]?.distance) ?? 0;
  const elevation = n(sums[0]?.elevation) ?? 0;
  const hikes = i(sums[0]?.hikes);
  const friends = i((await q(
    `select count(*) c from follows a join follows b on b.follower_id = a.followee_id and b.followee_id = a.follower_id where a.follower_id = ?`,
    [s(user.id)],
  ))[0]?.c);
  const mountains = (await allPlaces()).filter((place) => place.kind === "mountain");
  const climbed = new Set<string>();
  for (const place of mountains) {
    const hit = await q(
      `select hp.lat, hp.lng, h.distance_m from hike_points hp
       join hikes h on h.id = hp.hike_id
       where h.user_id = ? and h.status = 'completed' and h.clean = 1 and h.distance_m >= 200
         and hp.lat between ? and ? and hp.lng between ? and ?
       limit 30`,
      [s(user.id), place.lat - 0.006, place.lat + 0.006, place.lng - 0.006, place.lng + 0.006],
    );
    if (hit.some((row) => haversine({ lat: n(row.lat) ?? 0, lng: n(row.lng) ?? 0 }, place) <= 500)) climbed.add(place.id);
  }
  const defs: { id: string; title: string; detail: string; progress: number; goal: number }[] = [
    { id: "first-hike", title: "踏出第一步", detail: "完成第一筆乾淨的紀錄", progress: hikes, goal: 1 },
    { id: "dist-10", title: "十公里", detail: "累積距離 10 公里", progress: distance, goal: 10_000 },
    { id: "dist-50", title: "五十公里", detail: "累積距離 50 公里", progress: distance, goal: 50_000 },
    { id: "dist-100", title: "百公里", detail: "累積距離 100 公里", progress: distance, goal: 100_000 },
    { id: "ele-1000", title: "爬升一千", detail: "累積爬升 1,000 公尺", progress: elevation, goal: 1000 },
    { id: "ele-5000", title: "爬升五千", detail: "累積爬升 5,000 公尺", progress: elevation, goal: 5000 },
    { id: "peak-1", title: "第一座山", detail: "有紀錄經過資料庫裡的一座山", progress: climbed.size, goal: 1 },
    { id: "peak-5", title: "五座山", detail: "經過五座不同的山", progress: climbed.size, goal: 5 },
    { id: "peak-10", title: "十座山", detail: "經過十座不同的山", progress: climbed.size, goal: 10 },
    { id: "yushan", title: "玉山", detail: "乾淨紀錄經過玉山主峰", progress: climbed.has("yushan") ? 1 : 0, goal: 1 },
    { id: "xueshan", title: "雪山", detail: "乾淨紀錄經過雪山主峰", progress: climbed.has("xueshan") ? 1 : 0, goal: 1 },
    { id: "friends-1", title: "山友", detail: "有一位互相追蹤的朋友", progress: friends, goal: 1 },
  ];
  return json({
    ok: true,
    stats: { distanceM: distance, elevationGainM: elevation, hikes, peaks: climbed.size, friends },
    achievements: defs.map((item) => ({ ...item, progress: Math.min(item.progress, item.goal), earned: item.progress >= item.goal })),
  });
}

async function partners(req: Request, url: URL) {
  const user = await requireUser(req);
  const placeId = url.searchParams.get("placeId") || "";
  const places = await allPlaces();
  const place = places.find((item) => item.id === placeId) ?? null;
  if (!place) return json({ ok: true, place: null, partners: [], posts: [] });
  const rows = await q(
    `select distinct u.id, u.name, u.avatar_url, u.bio
     from hike_points hp
     join hikes h on h.id = hp.hike_id
     join users u on u.id = h.user_id
     where h.status = 'completed' and h.clean = 1 and h.user_id != ?
       and hp.lat between ? and ? and hp.lng between ? and ?
     limit 80`,
    [s(user.id), place.lat - 0.01, place.lat + 0.01, place.lng - 0.01, place.lng + 0.01],
  );
  const partners = [];
  for (const row of rows) {
    const near = await q(
      `select lat, lng from hike_points hp join hikes h on h.id = hp.hike_id
       where h.user_id = ? and h.clean = 1 and hp.lat between ? and ? and hp.lng between ? and ? limit 20`,
      [s(row.id), place.lat - 0.008, place.lat + 0.008, place.lng - 0.008, place.lng + 0.008],
    );
    if (!near.some((point) => haversine({ lat: n(point.lat) ?? 0, lng: n(point.lng) ?? 0 }, place) <= 800)) continue;
    const hidden = await q(
      `select 1 as x from blocks where (blocker_id = ? and blocked_id = ?) or (blocker_id = ? and blocked_id = ?) limit 1`,
      [s(user.id), s(row.id), s(row.id), s(user.id)],
    );
    if (hidden.length) continue;
    partners.push({ user: publicUser(row), label: `近期在${place.name}附近有紀錄` });
    if (partners.length >= 30) break;
  }
  const postRows = await q(
    `select id from posts where deleted_at is null and parent_id is null and group_hike = 1
     and (group_place_id = ? or place_id = ?) order by created_at desc limit 20`,
    [place.id, place.id],
  );
  const posts = await loadPosts(postRows.map((row) => s(row.id)), s(user.id));
  return json({ ok: true, place: { id: place.id, name: place.name }, partners, posts });
}

async function adminReports(req: Request) {
  const user = await requireUser(req);
  if (!isAdmin(user)) throw new HttpError(403, "只有管理員可以看檢舉。");
  const rows = await q(
    `select r.*, u.name as reporter_name from reports r join users u on u.id = r.reporter_id order by r.created_at desc limit 100`,
  );
  return json({
    ok: true,
    reports: rows.map((row) => ({
      id: s(row.id),
      reporterName: s(row.reporter_name),
      targetType: s(row.target_type),
      targetId: s(row.target_id),
      reason: s(row.reason),
      createdAt: s(row.created_at),
    })),
  });
}

async function nearbyPlaces(url: URL) {
  const lat = Number(url.searchParams.get("lat"));
  const lng = Number(url.searchParams.get("lng"));
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) throw new HttpError(400, "需要你現在的位置。");
  const places = (await q(`select * from places`)).map(placeFromRow);
  const ranked = places
    .map((place) => ({ ...place, distanceM: haversine(place, { lat, lng }) }))
    .sort((a, b) => (a.distanceM ?? 0) - (b.distanceM ?? 0));
  return json({ ok: true, places: ranked });
}

async function weather(url: URL) {
  const lat = Number(url.searchParams.get("lat"));
  const lng = Number(url.searchParams.get("lng"));
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) throw new HttpError(400, "缺少座標。");
  const endpoint = new URL("https://api.open-meteo.com/v1/forecast");
  endpoint.searchParams.set("latitude", String(lat));
  endpoint.searchParams.set("longitude", String(lng));
  endpoint.searchParams.set("current", "temperature_2m,weather_code,wind_speed_10m");
  endpoint.searchParams.set("timezone", "Asia/Taipei");
  const res = await fetch(endpoint, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new HttpError(502, "目前讀不到天氣。");
  const data = (await res.json()) as { current?: { temperature_2m?: number; weather_code?: number; wind_speed_10m?: number } };
  const code = data.current?.weather_code ?? -1;
  return json({
    ok: true,
    weather: {
      temperatureC: data.current?.temperature_2m ?? null,
      windKmh: data.current?.wind_speed_10m ?? null,
      summary: weatherText(code),
      credit: "天氣資料：Open-Meteo（CC BY 4.0）",
    },
  });
}

function weatherText(code: number): string {
  if (code === 0) return "晴";
  if (code <= 3) return "多雲";
  if (code <= 48) return "霧";
  if (code <= 67) return "雨";
  if (code <= 77) return "雪";
  if (code <= 82) return "陣雨";
  if (code < 0) return "沒有資料";
  return "雷雨";
}

async function leaderboards(req: Request, url: URL) {
  const viewer = await requireUser(req);
  const period = url.searchParams.get("period") === "week" || url.searchParams.get("period") === "month" ? url.searchParams.get("period")! : "all";
  const metricName = url.searchParams.get("metric") || "distance";
  const metric = (["distance", "elevation", "steps", "hikes"] as const).includes(metricName as "distance")
    ? (metricName as "distance" | "elevation" | "steps" | "hikes")
    : "distance";
  const scope = url.searchParams.get("scope") === "friends" ? "friends" : "global";
  const since = period === "week" ? Date.now() - 7 * 864e5 : period === "month" ? Date.now() - 30 * 864e5 : 0;
  const rows = await q(
    `select h.user_id, h.distance_m, h.elevation_gain_m, h.steps, h.steps_estimated, h.started_at, h.ended_at, h.pause_ms, h.paused_at, h.status,
            u.name, u.avatar_url, u.bio
     from hikes h join users u on u.id = h.user_id
     where h.status = 'completed' and h.clean = 1`,
  );
  const friendIds = new Set<string>([s(viewer.id)]);
  if (scope === "friends") {
    const mutual = await q(
      `select a.followee_id as id from follows a
       join follows b on b.follower_id = a.followee_id and b.followee_id = a.follower_id
       where a.follower_id = ?`,
      [s(viewer.id)],
    );
    mutual.forEach((row) => friendIds.add(s(row.id)));
  }
  const totals = new Map<string, { user: PublicUser; distance: number; elevation: number; steps: number; hikes: number }>();
  for (const row of rows) {
    const id = s(row.user_id);
    if (scope === "friends" && !friendIds.has(id)) continue;
    if (since && Date.parse(s(row.started_at)) < since) continue;
    const scored = scoreHike(row);
    if (!scored) continue;
    const current = totals.get(id) ?? {
      user: { id, name: s(row.name), avatarUrl: row.avatar_url ? s(row.avatar_url) : null, bio: s(row.bio) },
      distance: 0,
      elevation: 0,
      steps: 0,
      hikes: 0,
    };
    current.distance += scored.distance;
    current.elevation += scored.elevation;
    current.steps += scored.steps;
    current.hikes += 1;
    totals.set(id, current);
  }
  const ranked = [...totals.values()].sort((a, b) => b[metric] - a[metric]);
  const board = ranked.slice(0, 30).map((row, index) => ({ rank: index + 1, ...row, mine: row.user.id === s(viewer.id) }));
  const mineIndex = ranked.findIndex((row) => row.user.id === s(viewer.id));
  const mine = mineIndex >= 0 ? { rank: mineIndex + 1, ...ranked[mineIndex], mine: true } : null;
  return json({ ok: true, period, metric, scope, rows: board, mine });
}

function scoreHike(row: Row): { distance: number; elevation: number; steps: number } | null {
  const distance = n(row.distance_m) ?? 0;
  const elevation = n(row.elevation_gain_m) ?? 0;
  const duration = durationMs(row);
  if (distance < 200 || distance > 80_000 || elevation < 0 || elevation > 6000) return null;
  if (duration > 0 && distance / (duration / 1000) > 4) return null;
  let steps = 0;
  if (i(row.steps_estimated) === 0 && row.steps != null) {
    const value = i(row.steps);
    if (value > 0 && value < 150_000 && value < distance / 0.35) steps = value;
  }
  return { distance, elevation, steps };
}

async function suggestions(req: Request) {
  const viewer = await requireUser(req);
  const people = await q(
    `select u.* from users u
     where u.id != ?
       and u.id not in (select followee_id from follows where follower_id = ?)
       and u.id not in (select blocked_id from blocks where blocker_id = ?)
     order by u.created_at desc limit 8`,
    [s(viewer.id), s(viewer.id), s(viewer.id)],
  );
  return json({ ok: true, users: people.map(publicUser) });
}

async function listBookmarks(req: Request) {
  const user = await requireUser(req);
  const rows = await q(`select * from bookmarks where user_id = ? order by created_at desc limit 80`, [s(user.id)]);
  return json({
    ok: true,
    bookmarks: rows.map((row) => ({
      targetType: s(row.target_type),
      targetId: s(row.target_id),
      createdAt: s(row.created_at),
    })),
  });
}

async function addBookmark(req: Request) {
  const user = await requireUser(req);
  const body = await readJson(req);
  const targetType = s(body.targetType);
  const targetId = s(body.targetId);
  if (!["post", "hike", "place"].includes(targetType) || !targetId) throw new HttpError(400, "無法收藏這個。");
  await exec(
    `insert into bookmarks (user_id, target_type, target_id, created_at) values (?, ?, ?, ?) on conflict do nothing`,
    [s(user.id), targetType, targetId, nowIso()],
  );
  return json({ ok: true });
}

async function removeBookmark(req: Request) {
  const user = await requireUser(req);
  const body = await readJson(req);
  await exec(`delete from bookmarks where user_id = ? and target_type = ? and target_id = ?`, [
    s(user.id),
    s(body.targetType),
    s(body.targetId),
  ]);
  return json({ ok: true });
}

async function myStats(req: Request) {
  const user = await requireUser(req);
  const rows = await q(
    `select started_at, distance_m, elevation_gain_m, steps, steps_estimated, ended_at, pause_ms, paused_at, status
     from hikes where user_id = ? and status = 'completed' and clean = 1 order by started_at`,
    [s(user.id)],
  );
  const weeks = new Map<string, StatBucket>();
  const months = new Map<string, StatBucket>();
  const days = new Map<string, StatBucket>();
  for (const row of rows) {
    const scored = scoreHike(row);
    if (!scored) continue;
    const date = new Date(s(row.started_at));
    const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Taipei" }).format(date);
    addBucket(days, day, scored);
    addBucket(weeks, weekLabel(date), scored);
    addBucket(months, day.slice(0, 7), scored);
  }
  return json({
    ok: true,
    weeks: [...weeks.values()].slice(-12),
    months: [...months.values()].slice(-12),
    days: [...days.values()].map((bucket) => ({ date: bucket.label, ...bucket })),
  });
}

type StatBucket = { label: string; distance: number; elevation: number; steps: number; hikes: number };

function addBucket(map: Map<string, StatBucket>, label: string, scored: { distance: number; elevation: number; steps: number }) {
  const bucket = map.get(label) ?? { label, distance: 0, elevation: 0, steps: 0, hikes: 0 };
  bucket.distance += scored.distance;
  bucket.elevation += scored.elevation;
  bucket.steps += scored.steps;
  bucket.hikes += 1;
  map.set(label, bucket);
}

function weekLabel(date: Date): string {
  const taipei = new Date(date.getTime() + 8 * 3600 * 1000);
  const start = new Date(Date.UTC(taipei.getUTCFullYear(), taipei.getUTCMonth(), taipei.getUTCDate()));
  start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7));
  return start.toISOString().slice(0, 10);
}

async function hikeCardSvg(req: Request, id: string) {
  const user = await requireUser(req);
  const rows = await q(`select * from hikes where id = ? and user_id = ?`, [id, s(user.id)]);
  if (!rows[0]) throw new HttpError(404, "找不到這筆紀錄。");
  const hike = rows[0];
  const title = s(hike.title).replace(/[<>&]/g, "");
  const km = ((n(hike.distance_m) ?? 0) / 1000).toFixed(2);
  const ele = Math.round(n(hike.elevation_gain_m) ?? 0);
  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350" viewBox="0 0 1080 1350">
  <rect width="1080" height="1350" fill="#1C1916"/>
  <rect x="70" y="180" width="940" height="980" rx="48" fill="#6E6258" fill-opacity="0.45" stroke="#FAF6EB" stroke-opacity="0.35"/>
  <text x="110" y="280" fill="#A5BDC9" font-size="36" font-family="serif">踏踏</text>
  <text x="110" y="420" fill="#FAF6EB" font-size="72" font-family="serif">${title}</text>
  <text x="110" y="620" fill="#E6D5BB" font-size="84" font-family="serif">${km} 公里</text>
  <text x="110" y="740" fill="#FAF6EB" font-size="42" font-family="sans-serif">爬升 ${ele} 公尺</text>
  <text x="110" y="1080" fill="#FAF6EB" fill-opacity="0.7" font-size="32" font-family="sans-serif">最真實的爬山紀錄</text>
</svg>`;
  return new Response(svg, { headers: { "content-type": "image/svg+xml; charset=utf-8", "cache-control": "no-store" } });
}
