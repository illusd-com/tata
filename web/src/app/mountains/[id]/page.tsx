"use client";
import { useParams } from "next/navigation";
import { Frame } from "@/components/frame";
import { MountainScreen } from "@/components/place-screens";
export default function Page() {
  const params = useParams<{ id: string }>();
  return <Frame><MountainScreen id={params.id} /></Frame>;
}
