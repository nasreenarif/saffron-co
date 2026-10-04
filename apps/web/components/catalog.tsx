"use client";
import { useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Plus, Search } from "lucide-react";
import { money, type Product } from "@saffron/core";
import { useShop } from "./shop-context";
import { ProductArt } from "./product-art";
export function ProductCard({ product }: { product: Product }) {
  const { add } = useShop();
  return (
    <article className="product-card">
      <Link href={`/products/${product.slug}`} className="product-visual">
        <span className="product-pill">{product.category}</span>
        <ProductArt product={product} />
        <span className="view-product">
          <ArrowUpRight size={18} />
        </span>
      </Link>
      <div className="product-meta">
        <span>{product.size}</span>
        <span>{money(product.price)}</span>
      </div>
      <div className="product-name-row">
        <Link href={`/products/${product.slug}`}>
          <h3>{product.name}</h3>
        </Link>
        <button
          className="add-button"
          disabled={product.stock === 0}
          aria-label={`Add ${product.name} to bag`}
          onClick={() => add(product.id)}
        >
          <Plus size={18} />
        </button>
      </div>
      <p>{product.description}</p>
    </article>
  );
}
export function Featured() {
  const { products } = useShop();
  return (
    <div className="product-grid featured-grid">
      {products.slice(0, 3).map((p) => (
        <ProductCard key={p.id} product={p} />
      ))}
    </div>
  );
}
export function Catalog({
  initialCategory = "All",
}: {
  initialCategory?: string;
}) {
  const { products } = useShop();
  const [category, setCategory] = useState(
      ["Face wash", "Serum"].includes(initialCategory)
        ? initialCategory
        : "All",
    ),
    [search, setSearch] = useState(""),
    [sort, setSort] = useState("featured");
  const filtered = products
    .filter(
      (p) =>
        (category === "All" || p.category === category) &&
        `${p.name} ${p.description}`
          .toLowerCase()
          .includes(search.toLowerCase()),
    )
    .sort((a, b) =>
      sort === "low"
        ? a.price - b.price
        : sort === "high"
          ? b.price - a.price
          : 0,
    );
  return (
    <>
      <div className="catalog-tools">
        <div className="filter-tabs" role="group" aria-label="Product category">
          {["All", "Face wash", "Serum"].map((c) => (
            <button
              key={c}
              aria-pressed={c === category}
              onClick={() => setCategory(c)}
            >
              {c === "All" ? "All essentials" : c}
            </button>
          ))}
        </div>
        <div className="catalog-search">
          <Search size={17} />
          <input
            aria-label="Search products"
            placeholder="Find your everyday essential"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <select
          aria-label="Sort products"
          value={sort}
          onChange={(e) => setSort(e.target.value)}
        >
          <option value="featured">Featured</option>
          <option value="low">Price: low to high</option>
          <option value="high">Price: high to low</option>
        </select>
      </div>
      <p className="result-count">{filtered.length} everyday essentials</p>
      {filtered.length ? (
        <div className="product-grid">
          {filtered.map((p) => (
            <ProductCard key={p.id} product={p} />
          ))}
        </div>
      ) : (
        <div className="empty-state">
          <h2>A fresh search?</h2>
          <p>No products match that selection.</p>
          <button
            className="button outline"
            onClick={() => {
              setSearch("");
              setCategory("All");
            }}
          >
            Show all products
          </button>
        </div>
      )}
    </>
  );
}
export function ProductDetail({ slug }: { slug: string }) {
  const { products, add, settings } = useShop();
  const product = products.find((p) => p.slug === slug);
  if (!product) return <div className="empty-state">Product not found.</div>;
  return (
    <>
      <div className="breadcrumbs">
        <Link href="/shop">The collection</Link>
        <span>/</span>
        <span>{product.name}</span>
      </div>
      <div className="detail-grid">
        <div className="detail-art">
          <ProductArt product={product} />
        </div>
        <div className="detail-copy">
          <p className="eyebrow">
            {product.category} · {product.size}
          </p>
          <h1>{product.name}</h1>
          <p className="detail-description">{product.description}</p>
          <p className="detail-price">{money(product.price)}</p>
          <button
            className="button primary full"
            disabled={!product.stock}
            onClick={() => add(product.id)}
          >
            {product.stock ? "Add to your bag" : "Currently unavailable"}
            <Plus size={18} />
          </button>
          <p className="detail-shipping">
            Delivery {money(settings.shippingFee)}
            {settings.freeShippingThreshold > 0 &&
              ` · Free from ${money(settings.freeShippingThreshold)}`}
          </p>
          <details open>
            <summary>The little details</summary>
            <p>{product.detail}</p>
          </details>
          {product.approved && (
            <>
              <details>
                <summary>Ingredients</summary>
                <p>{product.ingredients}</p>
              </details>
              <details>
                <summary>How to use</summary>
                <p>{product.directions}</p>
              </details>
              <details>
                <summary>Care & precautions</summary>
                <p>{product.warnings}</p>
              </details>
            </>
          )}
          <details>
            <summary>Delivery & returns</summary>
            <p>
              {settings.deliveryEstimate ||
                "Delivery details will be available when ordering opens."}{" "}
              <Link href="/policies">Read our store policies</Link>
            </p>
          </details>
        </div>
      </div>
    </>
  );
}
