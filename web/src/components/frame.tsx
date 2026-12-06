"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Onboarding, onboardingSeen } from "./onboarding";
import { useMe } from "./state";

const items = [
  { href: "/feed", label: "動態" },
  { href: "/record", label: "紀錄" },
  { href: "/mountains", label: "山岳" },
  { href: "/partners", label: "夥伴" },
  { href: "/settings", label: "我的" },
];

export function Backdrop() {
  return <div className="backdrop" aria-hidden="true" />;
}

export function Pwa() {
  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }
  }, []);
  return null;
}

export function Frame({ children, nav = true }: { children: React.ReactNode; nav?: boolean }) {
  const path = usePathname();
  const { bootError, me } = useMe();
  const quiet = path === "/login" || path === "/privacy" || path === "/terms";
  const [intro, setIntro] = useState(false);
  useEffect(() => {
    if (me && !onboardingSeen()) setIntro(true);
  }, [me]);
  return (
    <>
      <main className="screen">
        {bootError ? <p className="banner error">{bootError}</p> : null}
        {quiet ? null : (
        <div className="spread" style={{ marginBottom: 16 }}>
          <Link href="/feed" className="kicker" style={{ textDecoration: "none" }}>
            踏踏
          </Link>
          <span className="row">
            <Link className="iconbtn" href="/search" aria-label="搜尋" style={{ textDecoration: "none" }}>
              尋
            </Link>
            <Link className="iconbtn" href="/notifications" aria-label="通知" style={{ textDecoration: "none" }}>
              {me && me.unreadNotifications > 0 ? me.unreadNotifications : "訊"}
            </Link>
          </span>
        </div>
        )}
        {children}
      </main>
      {intro ? <Onboarding onDone={() => { localStorage.setItem("tata-onboarded", "1"); setIntro(false); }} /> : null}
      {nav && !quiet ? (
        <nav className="nav">
          {items.map((item) => (
            <Link key={item.href} href={item.href} className={path === item.href || path.startsWith(item.href + "/") ? "active" : ""}>
              {item.label}
            </Link>
          ))}
        </nav>
      ) : null}
    </>
  );
}
