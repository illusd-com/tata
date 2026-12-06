import { createHmac, timingSafeEqual } from "crypto";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { exec, q, sha256 } from "./db";
import { HttpError, nid, nowIso, s } from "./http";

const JWKS = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));

export type GoogleProfile = { sub: string; email: string; name: string; picture: string | null };

function authSecret(): string {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new HttpError(503, "伺服器還沒有設定 AUTH_SECRET。");
  return secret;
}

export function requestOrigin(req: Request): string {
  const url = new URL(req.url);
  const forwardedHost = (req.headers.get("x-forwarded-host") || "").split(",")[0].trim();
  const forwardedProto = (req.headers.get("x-forwarded-proto") || "").split(",")[0].trim();
  const host = forwardedHost || url.host;
  const hostname = host.split(":")[0];
  const proto = forwardedProto || url.protocol.replace(":", "");
  const allowed =
    hostname === "tata.huhm.cc" ||
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname.endsWith(".vercel.app");
  if (!allowed) throw new HttpError(400, "這個網址不能用來登入。");
  if (hostname !== "localhost" && hostname !== "127.0.0.1" && proto !== "https") {
    throw new HttpError(400, "登入需要 HTTPS。");
  }
  return `${proto}://${host}`;
}

export function sessionCookie(token: string, secure: boolean): string {
  return [
    `tata_session=${encodeURIComponent(token)}`,
    "HttpOnly",
    "Path=/",
    "SameSite=Lax",
    `Max-Age=${60 * 60 * 24 * 30}`,
    secure ? "Secure" : "",
  ]
    .filter(Boolean)
    .join("; ");
}

export function clearCookie(secure: boolean): string {
  return ["tata_session=", "HttpOnly", "Path=/", "SameSite=Lax", "Max-Age=0", secure ? "Secure" : ""]
    .filter(Boolean)
    .join("; ");
}

export function signState(origin: string): string {
  const body = Buffer.from(
    JSON.stringify({ origin, exp: Date.now() + 10 * 60 * 1000, nonce: nid() }),
  ).toString("base64url");
  const sig = createHmac("sha256", authSecret()).update(body).digest("base64url");
  return `${body}.${sig}`;
}

export function readState(token: string, origin: string): void {
  const [body, sig] = token.split(".");
  if (!body || !sig) throw new HttpError(400, "登入狀態不正確，請再試一次。");
  const expected = createHmac("sha256", authSecret()).update(body).digest("base64url");
  const left = Buffer.from(sig);
  const right = Buffer.from(expected);
  if (left.length !== right.length || !timingSafeEqual(left, right)) {
    throw new HttpError(400, "登入狀態不正確，請再試一次。");
  }
  const data = JSON.parse(Buffer.from(body, "base64url").toString()) as { origin: string; exp: number };
  if (data.exp < Date.now()) throw new HttpError(400, "登入逾時，請再試一次。");
  if (data.origin !== origin) throw new HttpError(400, "登入網址不一致，請再試一次。");
}

export async function verifyGoogleIdToken(idToken: string): Promise<GoogleProfile> {
  const audience = process.env.GOOGLE_CLIENT_ID;
  if (!audience) throw new HttpError(503, "伺服器還沒有設定 GOOGLE_CLIENT_ID。");
  try {
    const { payload } = await jwtVerify(idToken, JWKS, {
      issuer: ["https://accounts.google.com", "accounts.google.com"],
      audience,
    });
    if (!payload.sub || !payload.email || payload.email_verified === false) {
      throw new HttpError(401, "Google 帳號沒有可用的信箱。");
    }
    const email = String(payload.email).toLowerCase();
    return {
      sub: String(payload.sub),
      email,
      name: String(payload.name || email.split("@")[0]).slice(0, 40),
      picture: typeof payload.picture === "string" ? payload.picture : null,
    };
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw new HttpError(401, "Google 登入憑證無效。");
  }
}

export async function upsertGoogleUser(profile: GoogleProfile) {
  const bySub = await q(`select * from users where google_sub = ?`, [profile.sub]);
  if (bySub[0]) {
    await exec(`update users set avatar_url = coalesce(avatar_url, ?) where id = ?`, [
      profile.picture,
      s(bySub[0].id),
    ]);
    return (await q(`select * from users where id = ?`, [s(bySub[0].id)]))[0];
  }
  const byEmail = await q(`select * from users where email = ?`, [profile.email]);
  if (byEmail[0]) {
    await exec(`update users set google_sub = ?, avatar_url = coalesce(avatar_url, ?) where id = ?`, [
      profile.sub,
      profile.picture,
      s(byEmail[0].id),
    ]);
    return (await q(`select * from users where id = ?`, [s(byEmail[0].id)]))[0];
  }
  const id = nid();
  await exec(
    `insert into users (id, email, name, avatar_url, bio, google_sub, home_radius_m, accent, created_at)
     values (?, ?, ?, ?, '', ?, 400, 'mist', ?)`,
    [id, profile.email, profile.name, profile.picture, profile.sub, nowIso()],
  );
  return (await q(`select * from users where id = ?`, [id]))[0];
}

export async function issueSession(userId: string): Promise<string> {
  const token = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64url");
  const expires = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
  await exec(`insert into sessions (token_hash, user_id, expires_at, created_at) values (?, ?, ?, ?)`, [
    await sha256(token),
    userId,
    expires,
    nowIso(),
  ]);
  return token;
}
