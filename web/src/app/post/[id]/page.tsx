"use client";
import { useParams } from "next/navigation";
import { Frame } from "@/components/frame";
import { PostScreen } from "@/components/social-screens";
export default function Page() {
  const params = useParams<{ id: string }>();
  return <Frame><PostScreen id={params.id} /></Frame>;
}
