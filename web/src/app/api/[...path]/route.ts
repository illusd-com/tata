import { dispatch } from "@/server/dispatch";
import { HttpError } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function handle(req: Request, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params;
  try {
    return await dispatch(req, path);
  } catch (err) {
    if (err instanceof HttpError) {
      return Response.json({ ok: false, error: err.message, ...err.extra }, { status: err.status, headers: { "cache-control": "no-store" } });
    }
    console.error(err);
    return Response.json({ ok: false, error: "伺服器暫時無法完成這個請求。" }, { status: 500, headers: { "cache-control": "no-store" } });
  }
}

export const GET = handle;
export const POST = handle;
export const PATCH = handle;
export const DELETE = handle;
