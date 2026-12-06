import type { Metadata, Viewport } from "next";
import { AppState } from "@/components/state";
import { Backdrop, Pwa } from "@/components/frame";
import "./globals.css";

export const metadata: Metadata = {
  title: "踏踏 TaTa",
  description: "最真實的爬山紀錄",
  applicationName: "踏踏",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "踏踏", statusBarStyle: "black-translucent" },
  icons: { icon: "/icons/icon-192.png", apple: "/icons/icon-192.png" },
};

export const viewport: Viewport = {
  themeColor: "#6E6258",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-Hant">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          href="https://fonts.googleapis.com/css2?family=Noto+Sans+TC:wght@400;500;700&family=Noto+Serif+TC:wght@600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>
        <Backdrop />
        <AppState>
          {children}
          <Pwa />
        </AppState>
      </body>
    </html>
  );
}
