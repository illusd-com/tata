"use client";
import { useParams } from "next/navigation";
import { Frame } from "@/components/frame";
import { ProfileScreen } from "@/components/social-screens";
export default function Page() {
  const params = useParams<{ id: string }>();
  return <Frame><ProfileScreen id={params.id} /></Frame>;
}
