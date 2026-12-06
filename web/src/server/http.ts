export class HttpError extends Error {
  status: number;
  extra: Record<string, unknown>;
  constructor(status: number, message: string, extra: Record<string, unknown> = {}) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

export function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return Response.json(body, {
    status,
    headers: { "cache-control": "no-store", ...headers },
  });
}

export function s(value: unknown): string {
  return value == null ? "" : String(value);
}

export function n(value: unknown): number | null {
  if (value == null || value === "") return null;
  const num = typeof value === "bigint" ? Number(value) : Number(value);
  return Number.isFinite(num) ? num : null;
}

export function i(value: unknown): number {
  return n(value) ?? 0;
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function nid(): string {
  return crypto.randomUUID();
}

export async function readJson(req: Request): Promise<Record<string, unknown>> {
  const text = await req.text();
  if (!text) return {};
  try {
    const value = JSON.parse(text) as unknown;
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      throw new HttpError(400, "JSON 格式不正確。");
    }
    return value as Record<string, unknown>;
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw new HttpError(400, "JSON 格式不正確。");
  }
}

export function route(
  method: string,
  path: string[],
  expect: string,
  pattern: string,
): Record<string, string> | null {
  if (method !== expect) return null;
  const parts = pattern.split("/").filter(Boolean);
  if (parts.length !== path.length) return null;
  const params: Record<string, string> = {};
  for (let index = 0; index < parts.length; index++) {
    const token = parts[index];
    if (token.startsWith(":")) params[token.slice(1)] = decodeURIComponent(path[index]);
    else if (token !== path[index]) return null;
  }
  return params;
}
