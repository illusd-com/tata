import { Frame } from "@/components/frame";
import Link from "next/link";

export default function OfflinePage() {
  return (
    <Frame>
      <div className="stack">
        <h2>現在沒有網路</h2>
        <p className="muted">你存過的紀錄仍可以打開。</p>
        <Link className="btn sand" href="/hikes">查看紀錄</Link>
      </div>
    </Frame>
  );
}
