import Link from "next/link";
import { Shell } from "@/components/shell";
export default function NotFound() {
  return (
    <Shell>
      <div className="empty-state page-section">
        <p className="eyebrow">A LITTLE DETOUR</p>
        <h1>This page wandered off.</h1>
        <p>Find your way back to the collection.</p>
        <Link className="button primary" href="/shop">
          Explore the shop
        </Link>
      </div>
    </Shell>
  );
}
