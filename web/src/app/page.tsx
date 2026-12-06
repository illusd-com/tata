"use client";

import { Frame } from "@/components/frame";
import { Landing } from "@/components/me-screens";

export default function Page() {
  return (
    <Frame nav={false}>
      <Landing />
    </Frame>
  );
}
