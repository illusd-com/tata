"use client";
import { Frame } from "@/components/frame";
import { LoginScreen } from "@/components/me-screens";
export default function Page() {
  return <Frame nav={false}><LoginScreen /></Frame>;
}
