import { createClient, type Client, type InValue } from "@libsql/client";
import { existsSync, readFileSync } from "fs";
import { join } from "path";
import places from "../../data/places.json";
import { HttpError, s } from "./http";

export type Row = Record<string, unknown>;

type PlaceSeed = (typeof places)[number];

let client: Client | null = null;
let ready: Promise<void> | null = null;

function database(): Client {
  const url = process.env.TURSO_DATABASE_URL;
  if (!url) throw new HttpError(503, "伺服器還沒有設定 TURSO_DATABASE_URL。");
  if (!client) {
    client = createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN });
  }
  return client;
}

async function raw(sql: string, args: InValue[] = []): Promise<Row[]> {
  const result = await database().execute({ sql, args });
  return result.rows as unknown as Row[];
}

export function ensureReady(): Promise<void> {
  if (!ready) {
    ready = migrate().catch((err) => {
      ready = null;
      throw err;
    });
  }
  return ready;
}

export async function q(sql: string, args: InValue[] = []): Promise<Row[]> {
  await ensureReady();
  return raw(sql, args);
}

export async function exec(sql: string, args: InValue[] = []): Promise<void> {
  await ensureReady();
  await raw(sql, args);
}

function schemaSql(): string {
  const candidates = [join(process.cwd(), "db/schema.sql"), join(process.cwd(), "web/db/schema.sql")];
  for (const path of candidates) {
    if (existsSync(path)) return readFileSync(path, "utf8");
  }
  throw new Error("找不到 db/schema.sql");
}

async function migrate() {
  const stripped = schemaSql().replace(/--[^\n]*/g, "");
  const statements = stripped
    .split(";")
    .map((part) => part.trim())
    .filter(Boolean);
  for (const statement of statements) await raw(statement);
  await seedPlaceList(places as PlaceSeed[], false);
}

export function assertPlace(place: PlaceSeed) {
  if (!place.id || !place.name) throw new Error("地點缺少 id 或名稱");
  if (!place.sourceTitle || !place.sourceUrl) throw new Error(`${place.name} 缺少可引用的來源`);
  if (place.kind !== "mountain" && place.kind !== "scenic") throw new Error(`${place.name} 的 kind 不正確`);
  if (place.lat < 21 || place.lat > 26.8 || place.lng < 118 || place.lng > 123) {
    throw new Error(`${place.name} 的座標不在臺灣範圍，請確認來源`);
  }
}

export async function seedPlaceList(list: PlaceSeed[], ensure = true) {
  if (ensure) await ensureReady();
  for (const place of list) {
    assertPlace(place);
    const args: InValue[] = [
      place.id,
      place.name,
      JSON.stringify(place.aliases ?? []),
      place.lat,
      place.lng,
      place.elevationM,
      place.region,
      place.kind,
      place.summary,
      place.sourceTitle,
      place.sourceUrl,
    ];
    await raw(
      `insert into places
        (id, name, aliases, lat, lng, elevation_m, region, kind, summary, source_title, source_url)
       values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       on conflict(id) do update set
        name = excluded.name,
        aliases = excluded.aliases,
        lat = excluded.lat,
        lng = excluded.lng,
        elevation_m = excluded.elevation_m,
        region = excluded.region,
        kind = excluded.kind,
        summary = excluded.summary,
        source_title = excluded.source_title,
        source_url = excluded.source_url`,
      args,
    );
  }
}

export async function sha256(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Buffer.from(digest).toString("hex");
}

export function tokenFrom(req: Request): string | null {
  const header = req.headers.get("authorization") || "";
  const bearer = header.match(/^Bearer\s+(.+)$/i);
  if (bearer) return bearer[1].trim();
  const cookie = req.headers.get("cookie") || "";
  const match = cookie.match(/(?:^|;\s*)tata_session=([^;]+)/);
  return match ? decodeURIComponent(match[1]) : null;
}

export async function userFromRequest(req: Request): Promise<Row | null> {
  const token = tokenFrom(req);
  if (!token) return null;
  const rows = await q(
    `select u.* from sessions s join users u on u.id = s.user_id
     where s.token_hash = ? and s.expires_at > ?`,
    [await sha256(token), new Date().toISOString()],
  );
  return rows[0] ?? null;
}

export async function requireUser(req: Request): Promise<Row> {
  const user = await userFromRequest(req);
  if (!user) throw new HttpError(401, "請先登入。");
  return user;
}

export function isAdminEmail(email: string): boolean {
  const list = (process.env.ADMIN_EMAILS || "")
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
  return list.includes(email.toLowerCase());
}

export function isAdmin(user: Row): boolean {
  return isAdminEmail(s(user.email));
}
