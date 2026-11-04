"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
export default function Login() {
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const router = useRouter();
  return (
    <main className="container page-section" style={{ maxWidth: 520 }}>
      <Link href="/" className="wordmark">
        Saffron <i>Co.</i>
      </Link>
      <p className="eyebrow">BUSINESS DASHBOARD</p>
      <h1>
        Welcome <em>back.</em>
      </h1>
      <form
        className="checkout-form"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError("");
          const f = new FormData(e.currentTarget);
          try {
            const r = await fetch("/api/auth", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                email: f.get("email"),
                password: f.get("password"),
              }),
            });
            const body = await r.json();
            if (!r.ok) throw new Error(body.error);
            router.replace("/admin");
            router.refresh();
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <label>
          Email
          <input
            name="email"
            type="email"
            autoComplete="username"
            required
            maxLength={254}
          />
        </label>
        <label>
          Password
          <input
            name="password"
            type="password"
            autoComplete="current-password"
            required
            maxLength={256}
          />
        </label>
        {error && (
          <p role="alert" className="error-message">
            {error}
          </p>
        )}
        <button className="button primary full" disabled={busy}>
          {busy ? "Signing in…" : "Sign in"}
        </button>
        <p>
          Access is available to invited staff. Contact the store owner if you
          need access or a password reset.
        </p>
      </form>
    </main>
  );
}
