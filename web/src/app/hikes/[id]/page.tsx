"use client";
import { useParams } from "next/navigation";
import { Frame } from "@/components/frame";
import { HikeDetailScreen } from "@/components/hike-screens";
export default function Page() {
  const params = useParams<{ id: string }>();
  return <Frame><HikeDetailScreen id={params.id} /></Frame>;
}
