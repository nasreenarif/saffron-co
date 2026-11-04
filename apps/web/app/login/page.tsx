"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { MfaPanel, type SecurityStatus } from "@/components/account-security";
export default function Login() {
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const router = useRouter();
  const [status, setStatus] = useState<SecurityStatus | null>(null);
  useEffect(() => {
    void fetch("/api/auth", { cache: "no-store" })
      .then(async (r) => {
        if (r.ok) {
          const d = await r.json();
          if (d.recovery) router.replace("/account/recover?scope=staff");
          else if (d.mfaRequired) setStatus(d);
        }
      })
      .catch(() =>
        setError("Unable to load your sign-in session. Please try again."),
      );
  }, [router]);
  const complete = () => {
    router.replace("/admin");
    router.refresh();
  };
  return (
    <main className="container page-section" style={{ maxWidth: 520 }}>
      <Link href="/" className="wordmark">
        Saffron <i>Co.</i>
      </Link>
      <p className="eyebrow">BUSINESS DASHBOARD</p>
      <h1>
        Welcome <em>back.</em>
      </h1>
      {status?.mfaRequired ? (
        <MfaPanel
          scope="staff"
          status={status}
          onComplete={complete}
          onCancel={async () => {
            const r = await fetch("/api/auth", { method: "DELETE" });
            if (!r.ok) throw new Error("Unable to sign out.");
            setStatus(null);
          }}
        />
      ) : (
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
              if (body.mfaRequired) setStatus(body);
              else complete();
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
          <Link href="/account/recover?scope=staff">Forgot password?</Link>
        </form>
      )}
    </main>
  );
}
