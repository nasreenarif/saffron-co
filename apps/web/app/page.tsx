import Link from "next/link";
import {
  ArrowUpRight,
  ArrowRight,
  Sun,
  Flower2,
  Heart,
  Package,
} from "lucide-react";
import { products } from "@saffron/core";
import { Shell } from "@/components/shell";
import { ProductArt } from "@/components/product-art";
import { Featured } from "@/components/catalog";
export default function Home() {
  return (
    <Shell>
      <section className="hero container">
        <div className="hero-copy">
          <p className="eyebrow">
            <span /> SMALL RITUALS. EVERYDAY JOY.
          </p>
          <h1>
            A little care.
            <br />A little <em>you.</em>
          </h1>
          <p className="hero-intro">
            Make a moment for yourself. Discover face washes and serums for a
            beautifully simple daily ritual.
          </p>
          <Link href="/shop" className="button primary">
            Find your everyday essential <ArrowUpRight size={18} />
          </Link>
          <div className="hero-footnote">
            <span className="sun-seal">
              <Sun size={24} />
            </span>
            <p>
              A fresh beginning,
              <br />
              <strong>from Saffron Co.</strong>
            </p>
          </div>
        </div>
        <div className="hero-still-life">
          <span className="hero-art-caption">THE ART OF EVERYDAY CARE</span>
          <div className="hero-sun" />
          <span className="hero-spark spark-one">✳</span>
          <div className="hero-podium" />
          <div className="hero-product hero-product-one">
            <ProductArt product={products[0]} />
          </div>
          <div className="hero-product hero-product-two">
            <ProductArt product={products[2]} />
          </div>
          <div className="hero-product hero-product-three">
            <ProductArt product={products[1]} />
          </div>
          <div className="hero-art-note">
            <Flower2 size={20} />
            <span>
              Less rush.
              <br />
              <i>More ritual.</i>
            </span>
          </div>
          <span className="hero-bottom-caption">
            A NEW SKINCARE STORY, STARTING IN PAKISTAN.
          </span>
        </div>
      </section>
      <div className="values-strip">
        <div className="container">
          <span>
            <Sun size={18} /> Little rituals, daily
          </span>
          <span>
            <Flower2 size={18} /> Thoughtfully chosen
          </span>
          <span>
            <Heart size={18} /> A family’s fresh beginning
          </span>
          <span>
            <Package size={18} /> Made for your shelf
          </span>
        </div>
      </div>
      <section className="section container">
        <div className="section-heading">
          <div>
            <p className="eyebrow">MEET YOUR EVERYDAY</p>
            <h2>
              Small steps.
              <br />
              <em>Lovely beginnings.</em>
            </h2>
          </div>
          <div>
            <p>
              Explore our face washes and serums.
              <br />A little something for your morning and evening.
            </p>
            <Link className="text-link" href="/shop">
              Explore all essentials <ArrowUpRight size={17} />
            </Link>
          </div>
        </div>
        <Featured />
      </section>
      <section className="story-band">
        <div className="container story-grid">
          <div className="story-art">
            <span className="story-circle" />
            <Flower2 size={142} strokeWidth={0.7} />
            <p>
              rooted in care.
              <br />
              <i>made for you.</i>
            </p>
            <span className="story-number">01 / OUR BEGINNING</span>
          </div>
          <div className="story-copy">
            <p className="eyebrow">A FAMILY STORY, A FRESH START</p>
            <h2>
              Good things
              <br />
              begin with <em>care.</em>
            </h2>
            <p>
              Saffron Co. begins with a mother’s idea: a skincare business built
              with care, one thoughtful choice at a time. We’re starting small,
              with room to grow.
            </p>
            <Link className="button outline" href="/about">
              Get to know Saffron Co. <ArrowUpRight size={17} />
            </Link>
          </div>
        </div>
      </section>
      <section className="section container routine-section">
        <p className="eyebrow">YOUR EVERYDAY, SIMPLIFIED</p>
        <h2>
          Make space for <em>a little ritual.</em>
        </h2>
        <div className="routine-grid">
          <Link href="/shop?category=Face%20wash">
            <span>01 / A FRESH START</span>
            <h3>Meet the face washes.</h3>
            <p>Explore our cleanser collection.</p>
            <ArrowRight />
          </Link>
          <Link href="/shop?category=Serum">
            <span>02 / A MOMENT FOR YOU</span>
            <h3>Discover the serums.</h3>
            <p>Find the next addition to your shelf.</p>
            <ArrowRight />
          </Link>
        </div>
      </section>
    </Shell>
  );
}
