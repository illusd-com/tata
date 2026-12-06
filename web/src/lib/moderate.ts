const MAX = 2000;

export function moderateText(text: string, photoCount: number): { ok: boolean; reason?: string } {
  const trimmed = text.trim();
  if (!trimmed && photoCount === 0) {
    return { ok: false, reason: "寫下一點內容，或加上照片。" };
  }
  if (trimmed.length > MAX) return { ok: false, reason: "內容超過 2000 字。" };
  const links = trimmed.match(/https?:\/\/|www\./gi);
  if (links && links.length > 5) return { ok: false, reason: "連結太多，請精簡後再發。" };
  if (/(.)\1{29,}/u.test(trimmed)) return { ok: false, reason: "內容看起來像洗版。" };
  if (/[\u0000-\u0008]/.test(trimmed)) return { ok: false, reason: "內容含有不支援的字元。" };
  return { ok: true };
}
