import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const OPEN_PAGES = new Set(["/login", "/privacy", "/terms"]);

function isStatic(pathname: string) {
  return (
    pathname.startsWith("/_next") ||
    pathname.startsWith("/icons/") ||
    pathname.startsWith("/bg/") ||
    pathname === "/sw.js" ||
    pathname === "/manifest.webmanifest" ||
    pathname === "/favicon.ico"
  );
}

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (isStatic(pathname) || pathname === "/api/health" || pathname.startsWith("/api/auth/")) {
    return NextResponse.next();
  }
  const cookie = req.cookies.get("tata_session")?.value;
  const bearer = req.headers.get("authorization");
  const signedIn = Boolean(cookie || bearer);
  if (pathname.startsWith("/api/")) {
    if (!signedIn) {
      return NextResponse.json({ ok: false, error: "請先登入。" }, { status: 401, headers: { "cache-control": "no-store" } });
    }
    return NextResponse.next();
  }
  if (signedIn && (pathname === "/" || pathname === "/login")) {
    const url = req.nextUrl.clone();
    url.pathname = "/feed";
    return NextResponse.redirect(url);
  }
  if (!signedIn && !OPEN_PAGES.has(pathname)) {
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image).*)"],
};
