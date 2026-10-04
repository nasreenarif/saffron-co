import Link from "next/link";
import { Flower2, ArrowUpRight } from "lucide-react";
import { Shell } from "@/components/shell";
export const metadata = { title: "Our story" };
export default function About() {
  return (
    <Shell>
      <section className="container page-section about-page">
        <p className="eyebrow">OUR BEGINNING</p>
        <h1>
          A mother’s idea.
          <br />
          <em>A new chapter.</em>
        </h1>
        <div className="about-grid">
          <div className="about-illustration">
            <Flower2 size={150} strokeWidth={0.8} />
            <span>
              Saffron <i>Co.</i>
            </span>
          </div>
          <div>
            <h2>
              Starting small,
              <br />
              with a lot of care.
            </h2>
            <p>
              Saffron Co. is a new family business taking its first steps in
              Pakistan. Our first collection will focus on face washes and
              serums, with the possibility of growing into more everyday
              essentials.
            </p>
            <p>
              Our approach is simple: make room for everyday care, with a
              collection that grows thoughtfully alongside our community.
            </p>
            <p>
              As the business grows, this space will tell the full story of the
              people, products and choices behind Saffron Co.
            </p>
            <Link className="button primary" href="/shop">
              Explore the first collection <ArrowUpRight size={17} />
            </Link>
          </div>
        </div>
      </section>
    </Shell>
  );
}
