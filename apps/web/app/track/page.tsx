"use client";
import { useEffect, useState } from "react";
import { Shell } from "@/components/shell";
export default function Track() {
  const [reference, setReference] = useState(""),
    [token, setToken] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [order, setOrder] = useState<{
      reference: string;
      status: string;
      created_at: string;
      carrier: string;
      tracking_number: string;
    } | null>(null);
  useEffect(() => {
    const [ref, key] = window.location.hash.slice(1).split(":");
    if (ref && key) {
      setReference(ref);
      setToken(key);
    }
  }, []);
  return (
    <Shell>
      <section className="container page-section" style={{ maxWidth: 680 }}>
        <p className="eyebrow">YOUR ORDER'S JOURNEY</p>
        <h1>
          A little closer
          <br />
          <em>to your door.</em>
        </h1>
        <p>
          Use the private tracking link from your order confirmation. Keep your
          access code private.
        </p>
        <form
          className="checkout-form"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError("");
            setOrder(null);
            try {
              const r = await fetch("/api/track", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  reference: reference.trim(),
                  token: token.trim(),
                }),
              });
              const data = await r.json();
              if (!r.ok) throw new Error(data.error);
              setOrder(data);
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <label>
            Order reference
            <input
              required
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              maxLength={50}
            />
          </label>
          <label>
            Private access code
            <input
              required
              type="password"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              maxLength={100}
            />
          </label>
          <button disabled={busy} className="button primary">
            {busy ? "Checking…" : "Track order"}
          </button>
        </form>
        {error && (
          <p role="alert" className="error-message">
            {error}
          </p>
        )}
        {order && (
          <section className="order-summary" aria-live="polite">
            <h2>{order.reference}</h2>
            <p>
              Status:{" "}
              <strong style={{ textTransform: "capitalize" }}>
                {order.status}
              </strong>
            </p>
            <p>Placed {new Date(order.created_at).toLocaleDateString()}</p>
            {order.carrier && <p>Courier: {order.carrier}</p>}
            {order.tracking_number && (
              <p>Tracking number: {order.tracking_number}</p>
            )}
          </section>
        )}
      </section>
    </Shell>
  );
}
