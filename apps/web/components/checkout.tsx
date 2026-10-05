"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, Check, LockKeyhole, Truck } from "lucide-react";
import { money, quote, type Customer } from "@saffron/core";
import { useShop } from "./shop-context";
type SavedDeliveryAddress = {
  id: string;
  label: string;
  recipientName: string;
  phone: string;
  address: string;
  city: string;
  isDefault: boolean;
};
export function Checkout() {
  const { products, cart, ready, clear, refresh, settings, mode } = useShop();
  const [customer, setCustomer] = useState<Customer>({
    name: "",
    email: "",
    phone: "",
    address: "",
    city: "",
    whatsappUpdates: true,
  });
  const [signedIn, setSignedIn] = useState(false);
  const [addresses, setAddresses] = useState<SavedDeliveryAddress[]>([]);
  const [addressChoice, setAddressChoice] = useState("");
  const [accountContact, setAccountContact] = useState({
    name: "",
    email: "",
    phone: "",
  });
  const [whatsappConsent, setWhatsappConsent] = useState(false);
  const [accountNotice, setAccountNotice] = useState("");
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [result, setResult] = useState<{
      reference: string;
      total: number;
      demo: boolean;
      trackingToken?: string;
    } | null>(null);
  const attempt = useRef({ signature: "", key: "" });
  useEffect(() => {
    let active = true;
    void fetch("/api/customer-auth", { cache: "no-store" })
      .then(async (response) => {
        const body = await response.json();
        if (!response.ok)
          throw new Error(body.error || "Unable to load your account.");
        if (active && body.user) {
          const contact = {
            name: body.user.name,
            email: body.user.email,
            phone: body.user.phone,
          };
          setAccountContact(contact);
          setCustomer((current) => ({
            ...current,
            ...contact,
          }));
          setSignedIn(true);
          const addressResponse = await fetch("/api/customer-addresses", {
            cache: "no-store",
          });
          const addressBody = await addressResponse.json();
          if (!addressResponse.ok)
            throw new Error(
              addressBody.error || "Unable to load saved delivery addresses.",
            );
          if (!active) return;
          const saved: SavedDeliveryAddress[] = addressBody.addresses;
          setAddresses(saved);
          const preferred = saved.find((address) => address.isDefault);
          if (preferred) {
            setAddressChoice(preferred.id);
            setCustomer((current) => ({
              ...current,
              name: preferred.recipientName,
              phone: preferred.phone,
              address: preferred.address,
              city: preferred.city,
            }));
          }
        }
      })
      .catch((cause) => {
        if (active) setAccountNotice((cause as Error).message);
      });
    return () => {
      active = false;
    };
  }, []);
  function chooseAddress(id: string) {
    setAddressChoice(id);
    const address = addresses.find((saved) => saved.id === id);
    if (!address) {
      setCustomer((current) => ({
        ...current,
        ...accountContact,
        address: "",
        city: "",
      }));
      return;
    }
    setCustomer((current) => ({
      ...current,
      name: address.recipientName,
      phone: address.phone,
      address: address.address,
      city: address.city,
    }));
  }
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
          customer: { ...customer, whatsappUpdates: whatsappConsent },
          lines: cart,
          expectedTotal: totals.total,
          idempotencyKey: attempt.current.key,
        }),
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(data.error || "Unable to submit your preview order.");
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
        <p>
          {result.demo
            ? "In the live store, the order number is emailed and WhatsApp asks you to confirm or cancel after review."
            : "We’ll email your order number. WhatsApp will ask you to confirm or cancel after the store reviews your order."}
        </p>
        {result.demo && (
          <div className="sample-callout">
            Development order. No payment or delivery will be arranged.
          </div>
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
  return (
    <>
      <div className="page-heading">
        <p className="eyebrow">ONE LAST LITTLE STEP</p>
        <h1>
          Make it <em>yours.</em>
        </h1>
        <p>
          {signedIn
            ? "Your saved details · Pakistan"
            : "Guest checkout · Pakistan"}
        </p>
      </div>
      <div className="checkout-grid">
        <form onSubmit={submit} className="checkout-form">
          {signedIn ? (
            <p className="account-note">
              Signed in. Your name, email and WhatsApp number are filled from{" "}
              <Link href="/account">your account</Link>.
            </p>
          ) : (
            <p className="account-note">
              Have an account? <Link href="/account">Sign in</Link> for faster
              checkout, or continue as a guest.
            </p>
          )}
          {accountNotice && !signedIn && (
            <p className="error-message" role="status">
              {accountNotice}
            </p>
          )}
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
          <h2>Where should it go?</h2>
          {signedIn && (
            <>
              <label>
                Saved delivery address
                <select
                  value={addressChoice}
                  onChange={(event) => chooseAddress(event.target.value)}
                >
                  <option value="">Enter a different address</option>
                  {addresses.map((address) => (
                    <option value={address.id} key={address.id}>
                      {address.label} · {address.city}
                      {address.isDefault ? " · Default" : ""}
                    </option>
                  ))}
                </select>
              </label>
              <p className="account-note">
                Manage saved addresses in{" "}
                <Link href="/account">your account profile</Link>.
              </p>
            </>
          )}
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
                {
                  name: "city",
                  label: "City",
                  placeholder: "Lahore",
                  type: "text",
                  maxLength: 80,
                },
              ] as const
            ).map((field) => (
              <label key={field.name}>
                {field.label}
                <input
                  required
                  type={field.type}
                  value={customer[field.name]}
                  placeholder={field.placeholder}
                  maxLength={field.maxLength}
                  readOnly={
                    signedIn && ["name", "email", "phone"].includes(field.name)
                  }
                  onChange={(e) =>
                    setCustomer({ ...customer, [field.name]: e.target.value })
                  }
                />
              </label>
            ))}
          </div>
          <label>
            Complete street address
            <textarea
              required
              rows={3}
              minLength={8}
              maxLength={300}
              value={customer.address}
              placeholder="Street, area, building / apartment"
              onChange={(e) =>
                setCustomer({ ...customer, address: e.target.value })
              }
            />
          </label>
          <div className="country-note">
            Delivery country <strong>Pakistan</strong>
          </div>
          <label className="check-row whatsapp-consent">
            <input
              type="checkbox"
              required
              checked={whatsappConsent}
              onChange={(event) => setWhatsappConsent(event.target.checked)}
            />
            <span>
              I agree to receive WhatsApp messages about this order, including a
              confirm-or-cancel request after review.
            </span>
          </label>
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
            disabled={busy || !!bagError || mode === "coming-soon"}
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
