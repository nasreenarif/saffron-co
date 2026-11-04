"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, Check, LockKeyhole, Truck } from "lucide-react";
import {
  money,
  quote,
  canDeliver,
  addressRules,
  type Customer,
} from "@saffron/core";
import { AddressFields } from "./address-fields";
import { useShop } from "./shop-context";
export function Checkout() {
  const { products, cart, ready, clear, refresh, settings, mode } = useShop();
  const [customer, setCustomer] = useState<Customer>({
    country: "",
    region: "",
    postalCode: "",
    addressLine2: "",
    name: "",
    email: "",
    phone: "",
    address: "",
    city: "",
  });
  const [error, setError] = useState(""),
    [account, setAccount] = useState<{ email: string } | null>(null),
    [accountReady, setAccountReady] = useState(false),
    [accountError, setAccountError] = useState(""),
    [busy, setBusy] = useState(false),
    [result, setResult] = useState<{
      reference: string;
      total: number;
      demo: boolean;
      trackingToken?: string;
    } | null>(null);
  async function loadAccount() {
    setAccountError("");
    try {
      const r = await fetch("/api/customer", { cache: "no-store" });
      if (!r.ok)
        throw new Error(
          "Unable to load your delivery details. Please try again.",
        );
      const data = await r.json();
      setAccount(data.user);
      if (data.user)
        setCustomer((c) => ({
          ...c,
          ...data.address,
          name: data.address?.name || data.user.name || c.name,
          email: data.user.email,
        }));
      setAccountReady(true);
    } catch {
      setAccountError(
        "Unable to load your delivery details. Please try again.",
      );
    }
  }
  useEffect(() => {
    void loadAccount();
  }, []);
  const attempt = useRef({ signature: "", key: "" });
  let totals: ReturnType<typeof quote> | null = null;
  let bagError = "";
  try {
    if (cart.length) totals = quote(cart, products, settings);
  } catch (e) {
    bagError = (e as Error).message;
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !totals) return;
    setBusy(true);
    setError("");
    const signature = JSON.stringify({ customer, lines: cart });
    if (attempt.current.signature !== signature)
      attempt.current = { signature, key: crypto.randomUUID() };
    try {
      const response = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customer,
          lines: cart,
          expectedTotal: totals.total,
          idempotencyKey: attempt.current.key,
        }),
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(
          data.error || "Unable to place your order. Please try again.",
        );
      setResult(data);
      clear();
      await refresh();
    } catch (e) {
      setError((e as Error).message);
      await refresh();
    } finally {
      setBusy(false);
    }
  }
  if (!ready) return <p className="empty-state">Getting your bag ready…</p>;
  if (result)
    return (
      <div className="confirmation">
        <span className="confirmation-check">
          <Check size={35} />
        </span>
        <p className="eyebrow">YOUR ORDER</p>
        <h1>
          Thank you for
          <br />
          <em>choosing us.</em>
        </h1>
        <p>
          Order <strong>{result.reference}</strong> has been received.
        </p>
        <p>{money(result.total)} · Cash on delivery</p>
        {result.demo ? (
          <div className="sample-callout">
            Development order. No email, payment or delivery will be arranged.
          </div>
        ) : (
          <p>
            A confirmation email will be sent to{" "}
            <strong>{account?.email || customer.email}</strong>. Keep your
            tracking link below.
          </p>
        )}
        {result.trackingToken && (
          <Link
            className="button outline"
            href={`/track#${result.reference}:${result.trackingToken}`}
          >
            Track your order
          </Link>
        )}
        <Link className="button primary" href="/shop">
          Back to the collection <ArrowRight size={17} />
        </Link>
      </div>
    );
  if (!cart.length)
    return (
      <div className="empty-state">
        <h1>Your bag is empty.</h1>
        <p>Explore a few everyday essentials first.</p>
        <Link className="button primary" href="/shop">
          Browse the collection
        </Link>
      </div>
    );
  if (!accountReady)
    return (
      <div className="empty-state">
        {accountError ? (
          <>
            <p role="alert">{accountError}</p>
            <button
              className="button outline"
              onClick={() => void loadAccount()}
            >
              Try again
            </button>
          </>
        ) : (
          <p>Loading your delivery details…</p>
        )}
      </div>
    );
  return (
    <>
      <div className="page-heading">
        <p className="eyebrow">ONE LAST LITTLE STEP</p>
        <h1>
          Make it <em>yours.</em>
        </h1>
        <p>Checkout · Pakistan delivery</p>
      </div>
      <div className="checkout-grid">
        <form onSubmit={submit} className="checkout-form">
          {mode === "development" && (
            <div className="sample-callout">
              Development checkout. Use fictional details; no delivery will be
              arranged.
            </div>
          )}
          {mode === "coming-soon" && (
            <div className="sample-callout">
              Our collection is getting ready. Ordering opens soon.
            </div>
          )}
          {account ? (
            <p>
              Signed in as <strong>{account.email}</strong>.{" "}
              <Link className="text-link" href="/account">
                Manage your saved address
              </Link>
            </p>
          ) : (
            <p>
              Already a customer?{" "}
              <Link className="text-link" href="/account?next=checkout">
                Sign in or create an account
              </Link>
              , or continue as a guest.
            </p>
          )}
          <AddressFields value={customer} onChange={setCustomer} />
          <h2>Contact details</h2>
          <div className="form-grid">
            {(
              [
                {
                  name: "name",
                  label: "Full name",
                  placeholder: "Your full name",
                  type: "text",
                  maxLength: 80,
                },
                {
                  name: "email",
                  label: "Email address",
                  placeholder: "you@example.com",
                  type: "email",
                  maxLength: 254,
                },
                {
                  name: "phone",
                  label: "Mobile number",
                  placeholder: "03001234567",
                  type: "tel",
                  maxLength: 20,
                },
              ] as const
            ).map((field) => (
              <label key={field.name}>
                {field.label}
                <input
                  required
                  readOnly={field.name === "email" && !!account}
                  type={field.type}
                  value={customer[field.name]}
                  placeholder={
                    field.name === "phone"
                      ? addressRules(customer.country)?.phone ||
                        "+country code and number"
                      : field.placeholder
                  }
                  maxLength={field.maxLength}
                  onChange={(e) =>
                    setCustomer({ ...customer, [field.name]: e.target.value })
                  }
                />
              </label>
            ))}
          </div>
          <h2>Payment method</h2>
          <div className="payment-option">
            <span className="radio-dot" />
            <div>
              <strong>Cash on delivery</strong>
              <p>Pay when your order arrives.</p>
            </div>
            <Truck size={22} />
          </div>
          {(error || bagError) && (
            <p className="error-message" role="alert">
              {error || bagError}
            </p>
          )}
          <button
            className="button primary full"
            disabled={
              busy ||
              !!bagError ||
              mode === "coming-soon" ||
              !canDeliver(customer.country)
            }
          >
            {busy ? "Placing your order…" : "Place order"}
            <ArrowRight size={17} />
          </button>
          <Link href="/policies" className="text-link">
            Read store policies
          </Link>
          <p className="checkout-disclaimer">
            <LockKeyhole size={13} /> No account needed. By ordering, you agree
            to our store policies.
          </p>
        </form>
        <aside className="order-summary">
          <p className="eyebrow">YOUR LITTLE COLLECTION</p>
          {cart.map((l) => {
            const p = products.find((p) => p.id === l.productId);
            return (
              <div className="summary-line" key={l.productId}>
                <span>
                  {p?.name || "Unavailable product"}
                  <small>
                    {p?.size} · Qty {l.quantity}
                  </small>
                </span>
                <strong>{money((p?.price || 0) * l.quantity)}</strong>
              </div>
            );
          })}
          {totals && (
            <>
              <div className="summary-line">
                <span>Subtotal</span>
                <span>{money(totals.subtotal)}</span>
              </div>
              <div className="summary-line">
                <span>Delivery</span>
                <span>
                  {totals.shipping ? money(totals.shipping) : "Complimentary"}
                </span>
              </div>
              <div className="summary-line grand-total">
                <span>Total</span>
                <strong>{money(totals.total)}</strong>
              </div>
            </>
          )}
          <Link className="text-link" href="/shop">
            Keep exploring <ArrowRight size={15} />
          </Link>
        </aside>
      </div>
    </>
  );
}
