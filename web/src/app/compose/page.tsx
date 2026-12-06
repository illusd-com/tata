"use client";
import { Suspense } from "react";
import { Frame } from "@/components/frame";
import { ComposeScreen } from "@/components/social-screens";
export default function Page() {
  return (
    <Frame>
      <Suspense fallback={<p className="muted">準備發布…</p>}>
        <ComposeScreen />
      </Suspense>
    </Frame>
  );
}
