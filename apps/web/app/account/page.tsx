"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Shell } from "@/components/shell";
import { AddressFields } from "@/components/address-fields";
import { addressRules, money, type Customer } from "@saffron/core";
import {
  AccountSecurity,
  MfaPanel,
  type SecurityStatus,
} from "@/components/account-security";
import { EmailVerification } from "@/components/email-verification";
type Profile = SecurityStatus & {
  user: { id: string; name: string; email: string } | null;
  address?: Customer | null;
  local?: boolean;
  orders?: {
    reference: string;
    status: string;
    total: number;
    createdAt: string;
    carrier?: string;
    trackingNumber?: string;
  }[];
};
const blank: Customer = {
  name: "",
  email: "",
  phone: "",
  address: "",
  city: "",
  country: "",
  region: "",
  postalCode: "",
  addressLine2: "",
};
export default function Account() {
  const [profile, setProfile] = useState<Profile | null>(null),
    [verificationEmail, setVerificationEmail] = useState(""),
    [mode, setMode] = useState<"signin" | "signup">("signin"),
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false),
    [editingAddress, setEditingAddress] = useState(false),
    [address, setAddress] = useState(blank);
  async function load() {
    const r = await fetch("/api/customer", { cache: "no-store" });
    const data = await r.json();
    if (!r.ok) throw new Error(data.error);
    setProfile(data);
    setEditingAddress(!data.address);
    if (data.user)
      setAddress({
        ...blank,
        ...data.address,
        name: data.address?.name || data.user.name,
        email: data.user.email,
      });
  }
  useEffect(() => {
    void load().catch((e) => setError(e.message));
  }, []);
  return (
    <Shell>
      <section className="container page-section account-box">
        <p className="eyebrow">YOUR SAFFRON CO.</p>
        <h1>
          {profile?.user
            ? "Welcome back."
            : mode === "signup"
              ? "Join our little world."
              : "A little closer."}
        </h1>
        {profile?.local && (
          <p className="sample-callout">
            Development accounts stay on this computer. Use fictional details
            and a test password.
          </p>
        )}
        {error && (
          <p role="alert" className="error-message">
            {error}
          </p>
        )}
        {message && <p role="status">{message}</p>}
        {!profile && !error ? (
          <p>Loading your account…</p>
        ) : !profile ? (
          <button
            className="button outline"
            onClick={() => {
              setError("");
              void load().catch((e) => setError(e.message));
            }}
          >
            Try loading your account again
          </button>
        ) : profile.recovery ? (
          <p>
            Finish resetting your password.{" "}
            <Link href="/account/recover">Continue recovery</Link>
          </p>
        ) : profile.mfaRequired ? (
          <MfaPanel
            scope="customer"
            status={profile}
            onComplete={load}
            onCancel={async () => {
              const r = await fetch("/api/customer", { method: "DELETE" });
              if (!r.ok) throw new Error("Unable to sign out.");
              await load();
            }}
          />
        ) : verificationEmail ? (
          <>
            <EmailVerification
              initialEmail={verificationEmail}
              onComplete={async () => {
                setVerificationEmail("");
                setMessage("Email verified.");
                await load();
              }}
            />
            <button
              className="button outline"
              onClick={() => setVerificationEmail("")}
            >
              Back to sign in
            </button>
          </>
        ) : profile?.user ? (
          <>
            <p>Signed in as {profile.user.email}</p>
            <div className="editor-actions">
              <Link className="button primary" href="/checkout">
                Continue to checkout
              </Link>
              <button
                className="button outline"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  setError("");
                  setMessage("");
                  try {
                    const r = await fetch("/api/customer", {
                      method: "DELETE",
                    });
                    if (!r.ok)
                      throw new Error("Unable to sign out. Please try again.");
                    setProfile({ user: null, local: profile.local });
                    setAddress(blank);
                    setEditingAddress(false);
                    setMessage("Signed out.");
                  } catch (e) {
                    setError((e as Error).message);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Sign out
              </button>
            </div>
            <h2>Saved delivery address</h2>
            {profile.address && !editingAddress ? (
              <section
                className="saved-address"
                aria-label="Saved delivery address"
              >
                <p className="eyebrow">READY FOR YOUR NEXT ORDER</p>
                <address>
                  <strong>{profile.address.name}</strong>
                  <span>{profile.address.address}</span>
                  {profile.address.addressLine2 && (
                    <span>{profile.address.addressLine2}</span>
                  )}
                  <span>
                    {[
                      profile.address.city,
                      profile.address.region,
                      profile.address.postalCode,
                    ]
                      .filter(Boolean)
                      .join(", ")}
                  </span>
                  <span>
                    {addressRules(profile.address.country)?.name ||
                      profile.address.country}
                  </span>
                  <span>{profile.address.phone}</span>
                </address>
                <button
                  className="button outline"
                  onClick={() => {
                    setAddress({
                      ...blank,
                      ...profile.address,
                      email: profile.user!.email,
                    });
                    setMessage("");
                    setError("");
                    setEditingAddress(true);
                  }}
                >
                  Edit address
                </button>
              </section>
            ) : (
              <form
                className="checkout-form"
                onSubmit={async (e) => {
                  e.preventDefault();
                  setBusy(true);
                  setError("");
                  setMessage("");
                  try {
                    const r = await fetch("/api/customer", {
                      method: "PUT",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify(address),
                    });
                    const d = await r.json();
                    if (!r.ok) throw new Error(d.error);
                    setAddress({
                      ...blank,
                      ...d.address,
                      email: profile?.user?.email || address.email,
                    });
                    setProfile((current) =>
                      current ? { ...current, address: d.address } : current,
                    );
                    setEditingAddress(false);
                    setMessage("Address saved.");
                  } catch (e) {
                    setError((e as Error).message);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                <AddressFields value={address} onChange={setAddress} />
                <label>
                  Full name
                  <input
                    required
                    autoComplete="name"
                    maxLength={80}
                    value={address.name}
                    onChange={(e) =>
                      setAddress({ ...address, name: e.target.value })
                    }
                  />
                </label>
                <label>
                  Phone number
                  <input
                    type="tel"
                    required
                    autoComplete="tel"
                    maxLength={20}
                    value={address.phone}
                    onChange={(e) =>
                      setAddress({ ...address, phone: e.target.value })
                    }
                  />
                </label>
                <div className="editor-actions">
                  <button disabled={busy} className="button primary">
                    {busy ? "Saving address…" : "Save address"}
                  </button>
                  {profile.address && (
                    <button
                      type="button"
                      disabled={busy}
                      className="button outline"
                      onClick={() => {
                        setEditingAddress(false);
                        setError("");
                      }}
                    >
                      Cancel
                    </button>
                  )}
                </div>
              </form>
            )}
            <AccountSecurity />
            <h2>Your orders</h2>
            <div className="account-orders">
              {profile.orders?.length ? (
                profile.orders.map((o) => (
                  <article className="order-summary" key={o.reference}>
                    <h3>{o.reference}</h3>
                    <p>
                      {new Date(o.createdAt).toLocaleDateString()} ·{" "}
                      {money(o.total)}
                    </p>
                    <p>Status: {o.status}</p>
                    {o.carrier && (
                      <p>
                        {o.carrier} · {o.trackingNumber}
                      </p>
                    )}
                  </article>
                ))
              ) : (
                <p>
                  Orders placed while signed in will appear here. Earlier guest
                  orders remain accessible through their private tracking links.
                </p>
              )}
            </div>
          </>
        ) : (
          <>
            <div className="account-tabs">
              <button
                className={
                  "button " + (mode === "signin" ? "primary" : "outline")
                }
                onClick={() => {
                  setMode("signin");
                  setError("");
                  setMessage("");
                }}
              >
                Sign in
              </button>
              <button
                className={
                  "button " + (mode === "signup" ? "primary" : "outline")
                }
                onClick={() => {
                  setMode("signup");
                  setError("");
                  setMessage("");
                }}
              >
                Create account
              </button>
            </div>
            <form
              className="checkout-form"
              onSubmit={async (e) => {
                e.preventDefault();
                setBusy(true);
                setError("");
                setMessage("");
                const form = e.currentTarget;
                const f = new FormData(form);
                try {
                  if (
                    mode === "signup" &&
                    f.get("password") !== f.get("confirm")
                  )
                    throw new Error("Passwords do not match.");
                  const r = await fetch("/api/customer", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      action: mode,
                      name: f.get("name"),
                      email: f.get("email"),
                      password: f.get("password"),
                    }),
                  });
                  const d = await r.json();
                  if (!r.ok) throw new Error(d.error);
                  if (d.message) setMessage(d.message);
                  if (d.verificationRequired) {
                    form.reset();
                    setVerificationEmail(String(f.get("email")));
                  }
                  await load();
                  if (
                    d.user &&
                    new URLSearchParams(window.location.search).get("next") ===
                      "checkout"
                  )
                    window.location.assign("/checkout");
                } catch (e) {
                  setError((e as Error).message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              {mode === "signup" && (
                <label>
                  Full name
                  <input
                    name="name"
                    required
                    minLength={2}
                    maxLength={80}
                    autoComplete="name"
                  />
                </label>
              )}
              <label>
                Email address
                <input
                  name="email"
                  type="email"
                  required
                  maxLength={254}
                  autoComplete="email"
                />
              </label>
              <label>
                Password
                <input
                  name="password"
                  type="password"
                  required
                  minLength={10}
                  maxLength={128}
                  autoComplete={
                    mode === "signup" ? "new-password" : "current-password"
                  }
                />
              </label>
              {mode === "signup" && (
                <label>
                  Confirm password
                  <input
                    name="confirm"
                    type="password"
                    required
                    minLength={10}
                    maxLength={128}
                    autoComplete="new-password"
                  />
                </label>
              )}
              <p>
                Use at least 10 characters.{" "}
                <Link href="/policies">Read our privacy policy.</Link>
              </p>
              <button className="button primary full" disabled={busy}>
                {busy
                  ? "Please wait…"
                  : mode === "signup"
                    ? "Create account"
                    : "Sign in"}
              </button>
              {!profile.local && (
                <p>
                  <Link href="/account/verify">Verify email</Link> ·{" "}
                  <Link href="/account/recover">Forgot password?</Link>
                </p>
              )}
              <Link href="/checkout" className="text-link">
                Continue as a guest
              </Link>
            </form>
          </>
        )}
      </section>
    </Shell>
  );
}
