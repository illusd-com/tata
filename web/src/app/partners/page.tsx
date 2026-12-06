"use client";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { Frame } from "@/components/frame";
import { PartnersScreen } from "@/components/place-screens";

function Inner() {
  const params = useSearchParams();
  return <PartnersScreen placeId={params.get("placeId") || ""} />;
}

export default function Page() {
  return (
    <Frame>
      <Suspense fallback={<p className="muted">讀取山域…</p>}>
        <Inner />
      </Suspense>
    </Frame>
  );
}
