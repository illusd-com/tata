import type { Metadata } from "next";
import { Frame } from "@/components/frame";
import { ShareView } from "@/components/share-view";
import { sharedHikeData } from "@/server/dispatch";
import { HttpError } from "@/server/http";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const { token } = await params;
  try {
    const hike = await sharedHikeData(token);
    if (!hike) return { title: "分享已關閉 · 踏踏" };
    return { title: `${hike.title} · 踏踏`, description: `${hike.authorName} 分享的爬山紀錄` };
  } catch {
    return { title: "踏踏" };
  }
}

export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  let hike = null;
  let error = "";
  try {
    hike = await sharedHikeData(token);
    if (!hike) error = "這條分享連結已經關閉。";
  } catch (err) {
    error = err instanceof HttpError ? err.message : "目前讀不到這條紀錄。";
  }
  return (
    <Frame nav={false}>
      <ShareView token={token} initial={hike} error={error} />
    </Frame>
  );
}
