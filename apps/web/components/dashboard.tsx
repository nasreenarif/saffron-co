"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  money,
  defaultSettings,
  type StoreSettings,
  type Order,
  type Product,
} from "@saffron/core";
import { useShop } from "./shop-context";
type DashboardData = {
  products: Product[];
  orders: Order[];
  settings: StoreSettings;
  mode: string;
  launchConfigured: boolean;
  readiness?: { id: string; label: string; ready: boolean; detail: string }[];
  notifications: {
    id: string;
    status: string;
    event: string;
    attempts?: number;
    last_error?: string;
  }[];
};
export function Dashboard() {
  const [data, setData] = useState<DashboardData | null>(null),
    [tab, setTab] = useState("Overview"),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false),
    [failure, setFailure] = useState(""),
    [loading, setLoading] = useState(true),
    [dirty, setDirty] = useState(false),
    [version, setVersion] = useState(0),
    [edit, setEdit] = useState<Product | null>(null),
    [query, setQuery] = useState("");
  const router = useRouter();
  const { refresh } = useShop();
  async function load() {
    setFailure("");
    setLoading(true);
    try {
      const r = await fetch("/api/admin", { cache: "no-store" });
      if (r.status === 401) {
        setData(null);
        setEdit(null);
        router.replace("/login");
        return;
      }
      const body = await r.json();
      if (r.status === 403) {
        setData(null);
        setEdit(null);
      }
      if (!r.ok) throw new Error(body.error);
      setData(body);
      setVersion((v) => v + 1);
    } catch (e) {
      setFailure((e as Error).message);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    void load();
  }, []);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  function discardChanges() {
    if (dirty && !window.confirm("Discard your unsaved changes?")) return false;
    setDirty(false);
    return true;
  }
  const visibleOrders = (data?.orders || [])
    .filter(
      (o) =>
        tab !== "Orders" ||
        `${o.reference} ${o.customer.name} ${o.customer.email} ${o.customer.city}`
          .toLowerCase()
          .includes(query.trim().toLowerCase()),
    )
    .slice(0, tab === "Overview" ? 5 : 200);
  async function update(payload: unknown) {
    setBusy(true);
    setMessage("");
    setFailure("");
    try {
      const r = await fetch("/api/admin", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = await r.json();
      if (r.status === 401) {
        setData(null);
        setEdit(null);
        router.replace("/login");
        return;
      }
      if (r.status === 403) {
        setData(null);
        setEdit(null);
      }
      if (!r.ok) throw new Error(body.error);
      setDirty(false);
      setMessage("Saved successfully.");
      setEdit(null);
      await load();
      await refresh();
    } catch (e) {
      setFailure((e as Error).message || "Unable to save. Please try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="admin-layout">
      <aside className="admin-sidebar">
        <Link
          href="/"
          className="wordmark"
          onClick={(e) => {
            if (busy || !discardChanges()) e.preventDefault();
          }}
        >
          Saffron <i>Co.</i>
          <span>BUSINESS DASHBOARD</span>
        </Link>
        <nav aria-label="Dashboard">
          {["Overview", "Products", "Orders", "Settings"].map((t) => (
            <button
              key={t}
              disabled={busy || loading}
              aria-current={tab === t ? "page" : undefined}
              onClick={() => {
                if (t === tab || !discardChanges()) return;
                setTab(t);
                setEdit(null);
                setMessage("");
                setFailure("");
              }}
            >
              {t}
            </button>
          ))}
        </nav>
        <Link
          href="/"
          onClick={(e) => {
            if (busy || !discardChanges()) e.preventDefault();
          }}
        >
          Visit the store ↗
        </Link>
        <p className="admin-preview">
          {data?.mode === "development"
            ? "DEVELOPMENT WORKSPACE · Orders here are for testing."
            : "STAFF WORKSPACE"}
        </p>
        <button
          className="button outline"
          disabled={busy || loading}
          onClick={async () => {
            if (!discardChanges()) return;
            setEdit(null);
            setVersion((v) => v + 1);
            setBusy(true);
            setFailure("");
            setMessage("");
            try {
              const r = await fetch("/api/auth", { method: "DELETE" });
              if (!r.ok)
                throw new Error("Unable to sign out. Please try again.");
              setData(null);
              router.replace("/login");
              router.refresh();
            } catch (e) {
              setFailure((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          Sign out
        </button>
      </aside>
      <main className="admin-main">
        <div className="admin-top">
          <span>YOUR BUSINESS, AT A GLANCE</span>
          <button
            className="button outline"
            disabled={busy || loading}
            onClick={() => {
              if (!discardChanges()) return;
              setEdit(null);
              setVersion((v) => v + 1);
              setMessage("");
              void load();
            }}
          >
            {loading ? "Refreshing…" : "Refresh dashboard"}
          </button>
        </div>
        <div className="admin-title">
          <p className="eyebrow">SAFFRON CO. / {tab.toUpperCase()}</p>
          <h1>
            {tab === "Overview"
              ? "A fresh beginning."
              : tab === "Products"
                ? "Your collection."
                : tab === "Orders"
                  ? "Your orders."
                  : "Your store, your way."}
          </h1>
        </div>
        {failure && (
          <p className="error-message" role="alert">
            {failure}
          </p>
        )}
        {message && (
          <p className="admin-status" role="status">
            {message}
          </p>
        )}
        {!data ? (
          <p>
            {loading
              ? "Loading your workspace…"
              : "Your workspace could not be loaded. Use Refresh dashboard to try again."}
          </p>
        ) : (
          <>
            <div className="stat-grid">
              <div>
                <span>Orders</span>
                <strong>{data.orders.length}</strong>
                <small>Most recent 200 orders</small>
              </div>
              <div>
                <span>Non-cancelled order value</span>
                <strong>
                  {money(
                    data.orders
                      .filter((o) => o.status !== "Cancelled")
                      .reduce((s, o) => s + o.total, 0),
                  )}
                </strong>
                <small>Order value · not payment receipts</small>
              </div>
              <div>
                <span>Collection</span>
                <strong>
                  {data.products.length} <em>products</em>
                </strong>
                <small>
                  {data.products.reduce((s, p) => s + p.stock, 0)} units in
                  stock
                </small>
              </div>
            </div>
            {tab === "Overview" && (
              <section className="admin-panel">
                <h2>Launch readiness</h2>
                {data.readiness && (
                  <ul className="readiness-list">
                    {data.readiness.map((check) => (
                      <li key={check.id}>
                        <strong>
                          {check.ready ? "Ready" : "Action needed"} ·{" "}
                          {check.label}
                        </strong>
                        <p>{check.detail}</p>
                      </li>
                    ))}
                  </ul>
                )}
                {data.notifications.some(
                  (job) =>
                    (job.attempts || 0) >= 5 ||
                    job.last_error === "retry_window_expired",
                ) && (
                  <p role="alert">
                    Some emails need manual review. Automatic retries have
                    stopped to prevent duplicate messages. Check the email
                    delivery log before resending.
                  </p>
                )}
                <p>Emails awaiting delivery: {data.notifications.length}</p>

                <p>
                  Products need verified ingredients, directions and precautions
                  before approval. Production checkout also requires completed
                  delivery and policy settings.
                </p>
                <button
                  className="button outline"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    setMessage("");
                    setFailure("");
                    try {
                      const r = await fetch("/api/notifications", {
                        method: "POST",
                      });
                      const body = await r.json();
                      if (r.status === 401) {
                        setData(null);
                        router.replace("/login");
                        return;
                      }
                      if (!r.ok)
                        throw new Error(
                          body.error || "Unable to process email queue.",
                        );
                      setMessage(
                        body.message ||
                          `Emails sent: ${body.sent}; failed: ${body.failed}; awaiting confirmation: ${body.deferred || 0}`,
                      );
                      await load();
                      if (body.failed > 0 || body.deferred > 0)
                        setFailure(
                          `${body.failed} email(s) failed; ${body.deferred || 0} await delivery confirmation. Automatic retries use a delay. Review the delivery log before manually resending.`,
                        );
                    } catch (e) {
                      setFailure(
                        (e as Error).message ||
                          "Unable to process email queue.",
                      );
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  Process pending emails
                </button>
              </section>
            )}
            {tab === "Products" &&
              (edit ? (
                <ProductEditor
                  key={edit.id}
                  product={edit}
                  busy={busy}
                  onDirty={setDirty}
                  onCancel={() => {
                    if (discardChanges()) {
                      setEdit(null);
                      setFailure("");
                    }
                  }}
                  onSave={(p) => void update({ type: "product", ...p })}
                />
              ) : (
                <section className="admin-panel">
                  <div className="panel-heading">
                    <h2>Products & stock</h2>
                    <button
                      className="button primary"
                      disabled={busy || loading}
                      onClick={() =>
                        setEdit({
                          id: crypto.randomUUID(),
                          name: "New product",
                          slug: "new-product",
                          category: "Face wash",
                          description: "",
                          detail: "",
                          size: "",
                          price: 10000,
                          stock: 0,
                          color: "#dcb98c",
                          accent: "#71592e",
                          label: "SAFFRON",
                          published: false,
                          approved: false,
                        })
                      }
                    >
                      Add product
                    </button>
                  </div>
                  <div className="admin-catalog">
                    {data.products.map((p) => (
                      <article key={p.id}>
                        <div
                          className="product-swatch"
                          style={{ background: p.color }}
                        />
                        <div>
                          <h3>{p.name}</h3>
                          <p>
                            {p.category} · {p.size} · {money(p.price)}
                          </p>
                          <small>
                            {p.stock} in stock ·{" "}
                            {p.published === false ? "Hidden" : "Visible"} ·{" "}
                            {p.approved
                              ? "Verified"
                              : "Details awaiting approval"}
                          </small>
                        </div>
                        <button
                          className="button outline"
                          disabled={busy || loading}
                          onClick={() => setEdit(p)}
                        >
                          Edit {p.name}
                        </button>
                      </article>
                    ))}
                  </div>
                </section>
              ))}
            {tab === "Settings" && (
              <SettingsEditor
                key={version}
                settings={data.settings}
                busy={busy}
                onDirty={setDirty}
                onSave={(s) => void update({ type: "settings", settings: s })}
              />
            )}
            {(tab === "Orders" || tab === "Overview") && (
              <section className="admin-panel">
                <h2>{tab === "Overview" ? "Recent orders" : "Orders"}</h2>
                {tab === "Orders" && (
                  <input
                    disabled={busy}
                    aria-label="Search orders"
                    placeholder="Search reference, customer, email or city"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                )}
                <div className="order-list">
                  {visibleOrders.map((o) => (
                    <OrderEditor
                      key={o.id + "-" + o.status}
                      order={o}
                      busy={busy}
                      onSave={(input) =>
                        void update({ type: "order", ...input })
                      }
                    />
                  ))}
                </div>
                {!visibleOrders.length && (
                  <p>
                    {data.orders.length
                      ? "No orders match your search."
                      : "Your first order will appear here."}
                  </p>
                )}
              </section>
            )}
          </>
        )}
      </main>
    </div>
  );
}
function ProductEditor({
  product,
  busy,
  onSave,
  onCancel,
  onDirty,
}: {
  product: Product;
  busy: boolean;
  onSave: (p: Product & { expectedStock?: number }) => void;
  onCancel: () => void;
  onDirty: (dirty: boolean) => void;
}) {
  const [p, setP] = useState(product);
  useEffect(() => {
    onDirty(JSON.stringify(p) !== JSON.stringify(product));
  }, [p, product, onDirty]);
  const text = (key: keyof Product, label: string, multiline = false) => (
    <label>
      {label}
      {multiline ? (
        <textarea
          disabled={busy}
          rows={4}
          value={String(p[key] || "")}
          maxLength={key === "detail" ? 4000 : 8000}
          onChange={(e) => setP({ ...p, [key]: e.target.value })}
        />
      ) : (
        <input
          disabled={busy}
          value={String(p[key] || "")}
          maxLength={1000}
          onChange={(e) => setP({ ...p, [key]: e.target.value })}
        />
      )}
    </label>
  );
  return (
    <form
      className="admin-panel checkout-form"
      onSubmit={(e) => {
        e.preventDefault();
        onSave({ ...p, expectedStock: product.stock });
      }}
    >
      <h2>Edit product</h2>
      <div className="form-grid">
        {text("name", "Product name")}
        {text("slug", "Product URL slug")}
        <label>
          Category
          <select
            disabled={busy}
            value={p.category}
            onChange={(e) =>
              setP({ ...p, category: e.target.value as Product["category"] })
            }
          >
            <option>Face wash</option>
            <option>Serum</option>
          </select>
        </label>
        {text("size", "Size")}
        <label>
          Price (PKR)
          <input
            disabled={busy}
            type="number"
            min={1}
            step=".01"
            required
            value={p.price / 100}
            onChange={(e) =>
              setP({ ...p, price: Math.round(Number(e.target.value) * 100) })
            }
          />
        </label>
        <label>
          Stock
          <input
            disabled={busy}
            type="number"
            min={0}
            step="1"
            required
            value={p.stock}
            onChange={(e) => setP({ ...p, stock: Number(e.target.value) })}
          />
        </label>
      </div>
      {text("description", "Short description")}
      {text("detail", "Full description", true)}
      {text("imageUrl", "Product photo URL (HTTPS)")}
      <p>Leave the photo URL empty to use the current packaging artwork.</p>
      {text("ingredients", "Verified ingredients", true)}
      {text("directions", "Verified directions", true)}
      {text("warnings", "Verified precautions", true)}
      <label className="check-row">
        <input
          disabled={busy}
          type="checkbox"
          checked={p.approved === true}
          onChange={(e) => setP({ ...p, approved: e.target.checked })}
        />{" "}
        Product details verified against the supplier label
      </label>
      <label className="check-row">
        <input
          disabled={busy}
          type="checkbox"
          checked={p.published !== false}
          onChange={(e) => setP({ ...p, published: e.target.checked })}
        />{" "}
        Visible in the collection
      </label>
      <div className="editor-actions">
        <button className="button primary" disabled={busy}>
          Save product
        </button>
        <button
          type="button"
          className="button outline"
          disabled={busy}
          onClick={onCancel}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
function SettingsEditor({
  settings,
  busy,
  onSave,
  onDirty,
}: {
  settings: StoreSettings;
  busy: boolean;
  onSave: (s: StoreSettings) => void;
  onDirty: (dirty: boolean) => void;
}) {
  const [s, setS] = useState({ ...defaultSettings, ...settings });
  useEffect(() => {
    onDirty(
      JSON.stringify(s) !== JSON.stringify({ ...defaultSettings, ...settings }),
    );
  }, [s, settings, onDirty]);
  return (
    <form
      className="admin-panel checkout-form"
      onSubmit={(e) => {
        e.preventDefault();
        onSave(s);
      }}
    >
      <h2>Delivery, contact & policies</h2>
      <div className="form-grid">
        {(["shippingFee", "freeShippingThreshold"] as const).map((k) => (
          <label key={k}>
            {k === "shippingFee"
              ? "Delivery fee (PKR)"
              : "Free delivery threshold (PKR; 0 disables)"}
            <input
              disabled={busy}
              type="number"
              min={0}
              step=".01"
              value={s[k] / 100}
              onChange={(e) =>
                setS({ ...s, [k]: Math.round(Number(e.target.value) * 100) })
              }
            />
          </label>
        ))}
      </div>
      {(
        [
          "supportEmail",
          "supportPhone",
          "deliveryEstimate",
          "returnsPolicy",
          "privacyPolicy",
          "termsPolicy",
        ] as const
      ).map((k) => (
        <label key={k}>
          {
            {
              supportEmail: "Support email",
              supportPhone: "Support phone",
              deliveryEstimate: "Delivery areas & timeframe",
              returnsPolicy: "Returns & refunds policy",
              privacyPolicy: "Privacy policy",
              termsPolicy: "Terms of purchase",
            }[k]
          }
          <textarea
            disabled={busy}
            rows={k.includes("Policy") ? 6 : 2}
            maxLength={15000}
            value={s[k]}
            onChange={(e) => setS({ ...s, [k]: e.target.value })}
          />
        </label>
      ))}
      <label className="check-row">
        <input
          disabled={busy}
          type="checkbox"
          checked={s.checkoutEnabled}
          onChange={(e) => setS({ ...s, checkoutEnabled: e.target.checked })}
        />{" "}
        Enable ordering when the production launch configuration is complete
      </label>
      <button className="button primary" disabled={busy}>
        Save store settings
      </button>
    </form>
  );
}
function OrderEditor({
  order: o,
  busy,
  onSave,
}: {
  order: Order;
  busy: boolean;
  onSave: (input: {
    id: string;
    status: string;
    carrier: string;
    trackingNumber: string;
  }) => void;
}) {
  const [status, setStatus] = useState<string>(o.status),
    [carrier, setCarrier] = useState(o.carrier || ""),
    [trackingNumber, setTracking] = useState(o.trackingNumber || "");
  return (
    <article>
      <div>
        <strong>{o.reference}</strong>
        <small>{new Date(o.createdAt).toLocaleString("en-PK")}</small>
      </div>
      <div>
        <strong>{o.customer.name}</strong>
        <small>{o.customer.city}</small>
      </div>
      <strong>{money(o.total)}</strong>
      <span className={`order-badge ${o.status.toLowerCase()}`}>
        {o.status}
      </span>
      <details>
        <summary>Manage order</summary>
        <p>
          {o.customer.address}
          {o.customer.addressLine2 && <>, {o.customer.addressLine2}</>},{" "}
          {o.customer.city}
          {o.customer.region && <>, {o.customer.region}</>}
          {o.customer.postalCode && <> {o.customer.postalCode}</>}
          {o.customer.country && <> · {o.customer.country}</>}
        </p>
        <p>
          {o.customer.phone} · {o.customer.email}
        </p>
        {o.lines.map((l) => (
          <p key={l.productId}>
            {l.name} × {l.quantity} · {money(l.unitPrice * l.quantity)}
          </p>
        ))}
        <p>Delivery: {money(o.shipping)} · Cash on delivery</p>
        <form
          className="checkout-form"
          onSubmit={(e) => {
            e.preventDefault();
            onSave({ id: o.id, status, carrier, trackingNumber });
          }}
        >
          <label>
            Order status
            <select
              disabled={busy}
              value={status}
              onChange={(e) => setStatus(e.target.value)}
            >
              {[
                o.status,
                ...(
                  {
                    New: ["Confirmed", "Cancelled"],
                    Confirmed: ["Dispatched", "Cancelled"],
                    Dispatched: ["Delivered"],
                    Delivered: [],
                    Cancelled: [],
                  } as Record<string, string[]>
                )[o.status],
              ].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          {status === "Dispatched" && (
            <>
              <label>
                Courier
                <input
                  disabled={busy}
                  required
                  maxLength={100}
                  value={carrier}
                  onChange={(e) => setCarrier(e.target.value)}
                />
              </label>
              <label>
                Tracking number
                <input
                  disabled={busy}
                  required
                  maxLength={150}
                  value={trackingNumber}
                  onChange={(e) => setTracking(e.target.value)}
                />
              </label>
            </>
          )}
          {o.carrier && (
            <p>
              {o.carrier} · {o.trackingNumber}
            </p>
          )}
          <button
            disabled={busy || status === o.status}
            className="button outline"
          >
            Update order
          </button>
        </form>
      </details>
    </article>
  );
}
