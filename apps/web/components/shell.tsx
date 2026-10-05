"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, useEffect, useRef } from "react";
import {
  ShoppingBag,
  ArrowUpRight,
  X,
  Menu,
  Minus,
  Plus,
  Sun,
  ArrowRight,
} from "lucide-react";
import { money } from "@saffron/core";
import { useShop } from "./shop-context";
import { ProductArt } from "./product-art";
export function Shell({ children }: { children: React.ReactNode }) {
  const { cart, products, cartOpen, setCartOpen, setQuantity, settings, mode } =
    useShop();
  const [menu, setMenu] = useState(false);
  const pathname = usePathname();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    setMenu(false);
  }, [pathname]);
  useEffect(() => {
    if (cartOpen) {
      dialog.current?.showModal();
    } else dialog.current?.close();
  }, [cartOpen]);
  const count = cart.reduce((s, l) => s + l.quantity, 0);
  const subtotal = cart.reduce(
    (s, l) =>
      s + (products.find((p) => p.id === l.productId)?.price || 0) * l.quantity,
    0,
  );
  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <div className="announcement">
        <span>
          <Sun size={13} /> A little care, every day.
        </span>
        <span>SMALL RITUALS. EVERYDAY JOY.</span>
        <span>Pakistan · PKR</span>
      </div>
      <header className="site-header container">
        <Link className="wordmark" href="/" aria-label="Saffron Co. home">
          Saffron <i>Co.</i>
          <span>THE EVERYDAY RITUAL</span>
        </Link>
        <nav
          className={menu ? "main-nav open" : "main-nav"}
          aria-label="Main navigation"
        >
          <Link
            href="/shop"
            aria-current={pathname === "/shop" ? "page" : undefined}
          >
            The collection
          </Link>
          <Link
            href="/about"
            aria-current={pathname === "/about" ? "page" : undefined}
          >
            Our story
          </Link>
          <Link
            href="/help"
            aria-current={pathname === "/help" ? "page" : undefined}
          >
            A little help
          </Link>
          <Link
            href="/account"
            aria-current={pathname.startsWith("/account") ? "page" : undefined}
          >
            My account
          </Link>
        </nav>
        <div className="header-actions">
          <button
            className="bag-button"
            aria-label={`Open shopping bag, ${count} items`}
            onClick={() => setCartOpen(true)}
          >
            <ShoppingBag size={19} />
            <span>Bag</span>
            <b>{count}</b>
          </button>
          <button
            className="menu-button icon-button"
            aria-label="Toggle menu"
            aria-expanded={menu}
            onClick={() => setMenu(!menu)}
          >
            {menu ? <X /> : <Menu />}
          </button>
        </div>
      </header>
      <main id="main">{children}</main>
      <footer>
        <div className="container footer-grid">
          <div>
            <Link href="/" className="footer-wordmark">
              Saffron <i>Co.</i>
            </Link>
            <p>
              A little care.
              <br />A little closer to yourself.
            </p>
          </div>
          <div>
            <span className="eyebrow">EXPLORE</span>
            <Link href="/shop">The collection</Link>
            <Link href="/about">Our story</Link>
            <Link href="/help">Shipping & questions</Link>
          </div>
          <div>
            <span className="eyebrow">MADE WITH INTENTION</span>
            <p>
              A new skincare story, starting in Pakistan.
              <br />
              English storefront · Prices in PKR.
            </p>
            <Link href="/track">Track your order</Link>
            <Link href="/account">My account</Link>
            <Link href="/policies">Store policies</Link>
            <Link href="/admin" className="admin-link">
              Business dashboard <ArrowUpRight size={14} />
            </Link>
          </div>
        </div>
        <div className="container footer-bottom">
          <span>© {new Date().getFullYear()} Saffron Co.</span>
          <span>A little care, every day.</span>
          <span>Designed by Nasreen Arif</span>
        </div>
      </footer>
      <dialog
        ref={dialog}
        className="bag-dialog"
        onCancel={() => setCartOpen(false)}
        onClose={() => setCartOpen(false)}
      >
        <div className="drawer-head">
          <h2>
            Your little collection <span>({count})</span>
          </h2>
          <button
            className="icon-button"
            aria-label="Close shopping bag"
            onClick={() => setCartOpen(false)}
          >
            <X />
          </button>
        </div>
        {cart.length === 0 ? (
          <div className="empty-state">
            <ShoppingBag size={38} />
            <h3>Your bag is waiting.</h3>
            <p>Find a little something for your everyday ritual.</p>
            <Link
              className="button primary"
              href="/shop"
              onClick={() => setCartOpen(false)}
            >
              Explore the collection <ArrowRight size={17} />
            </Link>
          </div>
        ) : (
          <>
            <div className="bag-items">
              {cart.map((line) => {
                const product = products.find((p) => p.id === line.productId);
                if (!product)
                  return (
                    <div key={line.productId}>
                      Unavailable product{" "}
                      <button onClick={() => setQuantity(line.productId, 0)}>
                        Remove
                      </button>
                    </div>
                  );
                return (
                  <div className="bag-item" key={line.productId}>
                    <div className="bag-art">
                      <ProductArt product={product} />
                    </div>
                    <div>
                      <Link
                        href={`/products/${product.slug}`}
                        onClick={() => setCartOpen(false)}
                      >
                        {product.name}
                      </Link>
                      <p>
                        {product.size} · {money(product.price)}
                      </p>
                      <div className="quantity-control">
                        <button
                          aria-label={`Decrease ${product.name}`}
                          onClick={() =>
                            setQuantity(product.id, line.quantity - 1)
                          }
                        >
                          <Minus size={13} />
                        </button>
                        <span>{line.quantity}</span>
                        <button
                          disabled={
                            line.quantity >= Math.min(10, product.stock)
                          }
                          aria-label={`Increase ${product.name}`}
                          onClick={() =>
                            setQuantity(product.id, line.quantity + 1)
                          }
                        >
                          <Plus size={13} />
                        </button>
                      </div>
                    </div>
                    <button
                      className="icon-button remove-item"
                      aria-label={`Remove ${product.name}`}
                      onClick={() => setQuantity(product.id, 0)}
                    >
                      <X size={15} />
                    </button>
                  </div>
                );
              })}
            </div>
            <div className="drawer-total">
              <div>
                <span>Subtotal</span>
                <strong>{money(subtotal)}</strong>
              </div>
              <p>
                Delivery: {money(settings.shippingFee)}.
                {settings.freeShippingThreshold > 0 &&
                  ` Free from ${money(settings.freeShippingThreshold)}.`}
              </p>
              <Link
                className="button primary full"
                href="/checkout"
                onClick={() => setCartOpen(false)}
              >
                Continue to checkout <ArrowRight size={17} />
              </Link>
              <small>
                {mode === "development"
                  ? "Development checkout · no fulfilment"
                  : mode === "live"
                    ? "Cash on delivery available"
                    : "Ordering opens soon."}
              </small>
            </div>
          </>
        )}
      </dialog>
    </>
  );
}
