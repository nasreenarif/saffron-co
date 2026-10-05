"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, MapPin, UserRound } from "lucide-react";
import { money } from "@saffron/core";

type SavedAddress = {
  id: string;
  label: string;
  recipientName: string;
  phone: string;
  address: string;
  city: string;
  isDefault: boolean;
};
type AddressForm = Omit<SavedAddress, "id"> & { id?: string };
const emptyAddress: AddressForm = {
  label: "",
  recipientName: "",
  phone: "",
  address: "",
  city: "",
  isDefault: false,
};
type AccountData = {
  user: { id: string; email: string; name: string; phone: string } | null;
  addresses?: SavedAddress[];
  orders?: {
    reference: string;
    status: string;
    total: number;
    createdAt: string;
  }[];
};

export default function AccountPage() {
  const [data, setData] = useState<AccountData | null>(null);
  const [mode, setMode] = useState<"login" | "signup" | "forgot">("login");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [profile, setProfile] = useState({ name: "", email: "", phone: "" });
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileError, setProfileError] = useState("");
  const [profileNotice, setProfileNotice] = useState("");
  const [addresses, setAddresses] = useState<SavedAddress[]>([]);
  const [addressForm, setAddressForm] = useState<AddressForm>(emptyAddress);
  const [addressBusy, setAddressBusy] = useState(false);
  const [addressError, setAddressError] = useState("");
  const [addressNotice, setAddressNotice] = useState("");
  const router = useRouter();

  async function load() {
    const response = await fetch("/api/customer-auth", { cache: "no-store" });
    const body = await response.json();
    if (!response.ok)
      throw new Error(body.error || "Unable to load your account.");
    setData(body);
    if (body.user) {
      setProfile({
        name: body.user.name,
        email: body.user.email,
        phone: body.user.phone,
      });
      const addressResponse = await fetch("/api/customer-addresses", {
        cache: "no-store",
      });
      const addressBody = await addressResponse.json();
      if (!addressResponse.ok)
        throw new Error(addressBody.error || "Unable to load saved addresses.");
      setAddresses(addressBody.addresses);
    } else {
      setProfile({ name: "", email: "", phone: "" });
      setAddresses([]);
      setAddressForm({ ...emptyAddress });
      setProfileError("");
      setProfileNotice("");
      setAddressError("");
      setAddressNotice("");
    }
  }

  useEffect(() => {
    void load().catch((cause) => setError((cause as Error).message));
  }, []);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    try {
      const response = await fetch("/api/customer-auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: mode === "forgot" ? "recover" : mode,
          name: form.get("name"),
          email: form.get("email"),
          phone: form.get("phone"),
          password: form.get("password"),
        }),
      });
      const body = await response.json();
      if (!response.ok)
        throw new Error(body.error || "Unable to update your account.");
      if (mode === "signup") {
        setNotice(
          "Check your inbox and confirm your email. You’ll be signed in automatically after confirmation.",
        );
      } else if (mode === "forgot") {
        setNotice(body.message);
      } else {
        await load();
        router.refresh();
      }
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function updatePassword(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const currentPassword = String(form.get("currentPassword") || "");
    const password = String(form.get("password") || "");
    if (password !== form.get("confirmPassword")) {
      setError("The new passwords do not match.");
      setBusy(false);
      return;
    }
    try {
      const response = await fetch("/api/customer-auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "change-password",
          currentPassword,
          password,
        }),
      });
      const body = await response.json();
      if (!response.ok)
        throw new Error(body.error || "Unable to change your password.");
      formElement.reset();
      setNotice(body.message);
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function saveProfile(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setProfileBusy(true);
    setProfileError("");
    setProfileNotice("");
    try {
      const response = await fetch("/api/customer-auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "update-profile", ...profile }),
      });
      const body = await response.json();
      if (!response.ok)
        throw new Error(body.error || "Unable to update your profile.");
      await load();
      setProfileNotice(body.message);
    } catch (cause) {
      setProfileError((cause as Error).message);
    } finally {
      setProfileBusy(false);
    }
  }

  async function saveAddress(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAddressBusy(true);
    setAddressError("");
    setAddressNotice("");
    try {
      const response = await fetch("/api/customer-addresses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(addressForm),
      });
      const body = await response.json();
      if (!response.ok)
        throw new Error(body.error || "Unable to save this address.");
      setAddressForm(emptyAddress);
      await load();
      setAddressNotice("Delivery address saved.");
    } catch (cause) {
      setAddressError((cause as Error).message);
    } finally {
      setAddressBusy(false);
    }
  }

  async function removeAddress(id: string) {
    if (!window.confirm("Remove this saved delivery address?")) return;
    setAddressBusy(true);
    setAddressError("");
    setAddressNotice("");
    try {
      const response = await fetch("/api/customer-addresses", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      const body = await response.json();
      if (!response.ok)
        throw new Error(body.error || "Unable to remove this address.");
      if (addressForm.id === id) setAddressForm(emptyAddress);
      await load();
      setAddressNotice("Delivery address removed.");
    } catch (cause) {
      setAddressError((cause as Error).message);
    } finally {
      setAddressBusy(false);
    }
  }

  async function signOut() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/customer-auth", { method: "DELETE" });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Unable to sign out.");
      await load();
      router.refresh();
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="container page-section account-page">
      <p className="eyebrow">YOUR SAFFRON CO. ACCOUNT</p>
      {data?.user ? (
        <>
          <h1>
            Welcome <em>{data.user.name || "back"}.</em>
          </h1>
          <div className="admin-panel account-profile">
            <UserRound aria-hidden="true" />
            <div>
              <strong>{data.user.name}</strong>
              <p>{data.user.email}</p>
              <p>{data.user.phone}</p>
            </div>
            <button
              className="button outline"
              disabled={busy}
              onClick={signOut}
            >
              Sign out
            </button>
          </div>
          <h2>Personal information</h2>
          <form
            className="admin-panel checkout-form account-form"
            onSubmit={saveProfile}
          >
            <label>
              Full name
              <input
                value={profile.name}
                required
                minLength={2}
                maxLength={80}
                onChange={(event) =>
                  setProfile({ ...profile, name: event.target.value })
                }
              />
            </label>
            <label>
              Email address
              <input
                type="email"
                value={profile.email}
                required
                maxLength={254}
                onChange={(event) =>
                  setProfile({ ...profile, email: event.target.value })
                }
              />
            </label>
            <small>
              Changing your email requires confirmation at the new address.
            </small>
            <label>
              WhatsApp mobile number
              <input
                type="tel"
                value={profile.phone}
                required
                maxLength={20}
                onChange={(event) =>
                  setProfile({ ...profile, phone: event.target.value })
                }
              />
            </label>
            {profileError && (
              <p className="error-message" role="alert">
                {profileError}
              </p>
            )}
            {profileNotice && (
              <p className="admin-status" role="status">
                {profileNotice}
              </p>
            )}
            <button className="button primary" disabled={profileBusy}>
              {profileBusy ? "Saving…" : "Save profile"}
            </button>
          </form>
          <div className="account-section-heading">
            <h2>Saved delivery addresses</h2>
            <span>{addresses.length} of 10</span>
          </div>
          <div className="account-addresses">
            {addresses.map((address) => (
              <article className="admin-panel account-address" key={address.id}>
                <MapPin size={19} aria-hidden="true" />
                <div>
                  <strong>{address.label}</strong>
                  {address.isDefault && (
                    <span className="order-badge">Default</span>
                  )}
                  <p>
                    {address.recipientName} · {address.phone}
                  </p>
                  <p>
                    {address.address}, {address.city}
                  </p>
                </div>
                <div className="account-address-actions">
                  <button
                    className="button outline"
                    disabled={addressBusy}
                    onClick={() => {
                      setAddressForm(address);
                      setAddressError("");
                      setAddressNotice("");
                    }}
                  >
                    Edit
                  </button>
                  <button
                    className="button outline"
                    disabled={addressBusy}
                    onClick={() => void removeAddress(address.id)}
                  >
                    Remove
                  </button>
                </div>
              </article>
            ))}
          </div>
          <form
            className="admin-panel checkout-form account-form"
            onSubmit={saveAddress}
          >
            <h3>
              {addressForm.id
                ? "Edit delivery address"
                : "Add delivery address"}
            </h3>
            <div className="form-grid">
              <label>
                Label
                <input
                  value={addressForm.label}
                  placeholder="Home, Work…"
                  required
                  maxLength={40}
                  onChange={(event) =>
                    setAddressForm({
                      ...addressForm,
                      label: event.target.value,
                    })
                  }
                />
              </label>
              <label>
                Recipient name
                <input
                  value={addressForm.recipientName}
                  required
                  minLength={2}
                  maxLength={80}
                  onChange={(event) =>
                    setAddressForm({
                      ...addressForm,
                      recipientName: event.target.value,
                    })
                  }
                />
              </label>
              <label>
                WhatsApp mobile number
                <input
                  type="tel"
                  value={addressForm.phone}
                  placeholder="03001234567"
                  required
                  maxLength={20}
                  onChange={(event) =>
                    setAddressForm({
                      ...addressForm,
                      phone: event.target.value,
                    })
                  }
                />
              </label>
              <label>
                City
                <input
                  value={addressForm.city}
                  required
                  minLength={2}
                  maxLength={80}
                  onChange={(event) =>
                    setAddressForm({ ...addressForm, city: event.target.value })
                  }
                />
              </label>
            </div>
            <label>
              Complete street address
              <textarea
                value={addressForm.address}
                required
                minLength={8}
                maxLength={300}
                rows={3}
                onChange={(event) =>
                  setAddressForm({
                    ...addressForm,
                    address: event.target.value,
                  })
                }
              />
            </label>
            <label className="check-row">
              <input
                type="checkbox"
                checked={addressForm.isDefault}
                onChange={(event) =>
                  setAddressForm({
                    ...addressForm,
                    isDefault: event.target.checked,
                  })
                }
              />
              Use as my default delivery address
            </label>
            {addressError && (
              <p className="error-message" role="alert">
                {addressError}
              </p>
            )}
            {addressNotice && (
              <p className="admin-status" role="status">
                {addressNotice}
              </p>
            )}
            <div className="editor-actions">
              <button
                className="button primary"
                disabled={
                  addressBusy || (!addressForm.id && addresses.length >= 10)
                }
              >
                {addressBusy
                  ? "Saving…"
                  : addressForm.id
                    ? "Save address"
                    : "Add address"}
              </button>
              {addressForm.id && (
                <button
                  type="button"
                  className="button outline"
                  onClick={() => setAddressForm(emptyAddress)}
                >
                  Cancel edit
                </button>
              )}
            </div>
            <small>You can save up to 10 delivery addresses.</small>
          </form>
          <h2>Password & security</h2>
          <form
            className="admin-panel checkout-form account-form"
            onSubmit={updatePassword}
          >
            <p className="account-intro">
              For your security, enter your current password before choosing a
              new one.
            </p>
            <label>
              Current password
              <input
                name="currentPassword"
                type="password"
                autoComplete="current-password"
                required
                maxLength={256}
              />
            </label>
            <label>
              New password (at least 12 characters)
              <input
                name="password"
                type="password"
                autoComplete="new-password"
                minLength={12}
                required
                maxLength={256}
              />
            </label>
            <label>
              Confirm new password
              <input
                name="confirmPassword"
                type="password"
                autoComplete="new-password"
                minLength={12}
                required
                maxLength={256}
              />
            </label>
            {error && (
              <p className="error-message" role="alert">
                {error}
              </p>
            )}
            {notice && (
              <p className="admin-status" role="status">
                {notice}
              </p>
            )}
            <button className="button primary" disabled={busy}>
              {busy ? "Updating…" : "Change password"}
            </button>
          </form>
          <h2>Your orders</h2>
          <div className="admin-panel account-orders">
            {data.orders?.length ? (
              data.orders.map((order) => (
                <article key={order.reference}>
                  <div>
                    <strong>{order.reference}</strong>
                    <small>
                      {new Date(order.createdAt).toLocaleDateString()}
                    </small>
                  </div>
                  <span className="order-badge">{order.status}</span>
                  <strong>{money(order.total)}</strong>
                </article>
              ))
            ) : (
              <p>Your orders placed while signed in will appear here.</p>
            )}
          </div>
          <Link className="button primary" href="/shop">
            Continue shopping <ArrowRight size={17} />
          </Link>
        </>
      ) : (
        <>
          <h1>
            {mode === "login" ? (
              <>
                Welcome <em>back.</em>
              </>
            ) : mode === "signup" ? (
              <>
                Make it <em>yours.</em>
              </>
            ) : (
              <>
                Reset your <em>password.</em>
              </>
            )}
          </h1>
          <p className="account-intro">
            {mode === "forgot"
              ? "Enter the email address on your account. We’ll send a password reset link if an account exists."
              : "Create an account to keep your details handy and see orders placed while signed in. Guest checkout is always available."}
          </p>
          <form className="checkout-form account-form" onSubmit={submit}>
            {mode === "signup" && (
              <>
                <label>
                  Full name
                  <input name="name" required minLength={2} maxLength={80} />
                </label>
                <label>
                  WhatsApp mobile number
                  <input
                    name="phone"
                    type="tel"
                    autoComplete="tel"
                    placeholder="03001234567"
                    required
                    maxLength={20}
                  />
                </label>
              </>
            )}
            <label>
              Email address
              <input
                name="email"
                type="email"
                autoComplete="email"
                required
                maxLength={254}
              />
            </label>
            {mode !== "forgot" && (
              <label>
                Password {mode === "signup" && "(at least 12 characters)"}
                <input
                  name="password"
                  type="password"
                  autoComplete={
                    mode === "signup" ? "new-password" : "current-password"
                  }
                  required
                  minLength={mode === "signup" ? 12 : 1}
                  maxLength={256}
                />
              </label>
            )}
            {error && (
              <p className="error-message" role="alert">
                {error}
              </p>
            )}
            {notice && (
              <p className="admin-status" role="status">
                {notice}
              </p>
            )}
            <button className="button primary full" disabled={busy}>
              {busy
                ? "Please wait…"
                : mode === "signup"
                  ? "Create account"
                  : mode === "forgot"
                    ? "Send reset link"
                    : "Sign in"}
            </button>
            <div className="account-mode-actions">
              {mode === "login" && (
                <button
                  type="button"
                  className="text-link"
                  onClick={() => {
                    setMode("forgot");
                    setError("");
                    setNotice("");
                  }}
                >
                  Forgot password?
                </button>
              )}
              <button
                type="button"
                className="text-link"
                onClick={() => {
                  setMode(
                    mode === "signup" || mode === "forgot" ? "login" : "signup",
                  );
                  setError("");
                  setNotice("");
                }}
              >
                {mode === "login"
                  ? "New here? Create an account"
                  : mode === "forgot"
                    ? "Back to sign in"
                    : "Already have an account? Sign in"}
              </button>
            </div>
          </form>
        </>
      )}
    </section>
  );
}
