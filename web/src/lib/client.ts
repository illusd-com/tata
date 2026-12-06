import { readExif } from "@/lib/exif";
import type { HikeSummary } from "@/lib/types";

export class ApiError extends Error {
  status: number;
  reasons: string[];
  body: Record<string, unknown>;
  constructor(status: number, message: string, body: Record<string, unknown>) {
    super(message);
    this.status = status;
    this.reasons = Array.isArray(body.reasons) ? body.reasons.map(String) : [];
    this.body = body;
  }
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  if (init?.body && !(init.body instanceof FormData) && !headers.has("content-type")) {
    headers.set("content-type", "application/json");
  }
  let res: Response;
  try {
    res = await fetch(path, { ...init, headers, credentials: "include" });
  } catch {
    throw new ApiError(0, "現在沒有網路。已存下來的紀錄仍可在離線時查看。", {});
  }
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (res.status === 401 && !path.startsWith("/api/auth")) {
    if (typeof window !== "undefined" && !["/login", "/privacy", "/terms"].includes(window.location.pathname)) {
      await fetch("/api/auth/logout", { method: "POST", credentials: "include" }).catch(() => undefined);
      window.location.href = "/login";
    }
    throw new ApiError(401, String(body.error || "請先登入。"), body);
  }
  if (!res.ok || body.ok === false) {
    throw new ApiError(res.status, String(body.error || "請求失敗"), body);
  }
  return body as T;
}

export function formatMeters(meters: number): string {
  if (!Number.isFinite(meters)) return "—";
  if (meters < 1000) return `${Math.round(meters)} 公尺`;
  const km = meters / 1000;
  return `${km.toFixed(km < 10 ? 2 : 1)} 公里`;
}

export function formatDuration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  if (hours) return `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

export function formatWhen(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("zh-Hant-TW", {
    timeZone: "Asia/Taipei",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export async function preparePhoto(file: File): Promise<{ blob: Blob; lat: number | null; lng: number | null; takenAt: string | null }> {
  if (file.type.startsWith("video/")) throw new Error("踏踏只接受照片，不接受影片。");
  const buffer = await file.arrayBuffer();
  const meta = readExif(buffer);
  const bitmap = await createImageBitmap(new Blob([buffer], { type: file.type || "image/jpeg" }));
  const edge = Math.max(bitmap.width, bitmap.height);
  const scale = Math.min(1, 1600 / edge);
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("這個瀏覽器無法壓縮照片。");
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((result) => (result ? resolve(result) : reject(new Error("照片壓縮失敗"))), "image/jpeg", 0.82);
  });
  return { blob, ...meta };
}

function idb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("tata", 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("kv")) db.createObjectStore("kv");
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function idbSet(key: string, value: unknown) {
  const db = await idb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction("kv", "readwrite");
    tx.objectStore("kv").put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function idbGet<T>(key: string): Promise<T | null> {
  const db = await idb();
  const value = await new Promise<T | null>((resolve, reject) => {
    const tx = db.transaction("kv", "readonly");
    const request = tx.objectStore("kv").get(key);
    request.onsuccess = () => resolve((request.result as T) ?? null);
    request.onerror = () => reject(request.error);
  });
  db.close();
  return value;
}

export async function cacheHikes(hikes: HikeSummary[]) {
  try {
    await idbSet("hikes", hikes);
  } catch {
    /* private mode */
  }
}

export async function cachedHikes(): Promise<HikeSummary[]> {
  try {
    return (await idbGet<HikeSummary[]>("hikes")) ?? [];
  } catch {
    return [];
  }
}
