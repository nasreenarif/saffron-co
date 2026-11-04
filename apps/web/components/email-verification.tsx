"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  MfaPanel,
  securityRequest,
  type SecurityStatus,
} from "./account-security";
export function EmailVerification({
  recovery = false,
  initialEmail = "",
  onComplete,
}: {
  recovery?: boolean;
  initialEmail?: string;
  onComplete?: () => void | Promise<void>;
}) {
  const [scope, setScope] = useState<"staff" | "customer">("customer");
  const [email, setEmail] = useState(initialEmail),
    [code, setCode] = useState(""),
    [message, setMessage] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [status, setStatus] = useState<SecurityStatus | null>(null),
    [done, setDone] = useState(false),
    [local, setLocal] = useState(false);
  const initialized = useRef(false);
  useEffect(() => {
    if (initialized.current) return;
    initialized.current = true;
    const target =
      recovery && new URLSearchParams(location.search).get("scope") === "staff"
        ? "staff"
        : "customer";
    setScope(target);
    const fragment = new URLSearchParams(location.hash.slice(1));
    if (fragment.has("access_token") || fragment.has("error")) {
      history.replaceState(null, "", location.pathname + location.search);
      if (fragment.has("error")) {
        setError(
          "This email link is invalid, expired or already used. Request a new email below.",
        );
        return;
      }
      setBusy(true);
      void securityRequest(
        target,
        recovery ? "recovery_email_link" : "confirm_email_link",
        { accessToken: fragment.get("access_token") },
      )
        .then((data) => {
          if (recovery) setStatus(data);
          else setDone(true);
        })
        .catch((error) => setError(error.message))
        .finally(() => setBusy(false));
      return;
    }
    void fetch(`/api/security?scope=${target}`, { cache: "no-store" })
      .then(async (r) => {
        const d = await r.json();
        if (r.ok) {
          setLocal(!!d.local);
          if (d.recovery) setStatus(d);
        }
      })
      .catch(() =>
        setError(
          "Unable to load account services. Please refresh and try again.",
        ),
      );
  }, [recovery]);
  async function run(fn: () => Promise<void>) {
    setError("");
    setMessage("");
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  if (local)
    return (
      <p>
        Email verification and password recovery are available when online
        accounts are connected. <Link href="/account">Back to account</Link>
      </p>
    );
  if (done)
    return (
      <p role="status">
        {recovery
          ? "Password updated. Sign in with your new password."
          : "Email verified."}{" "}
        <Link href={scope === "staff" ? "/login" : "/account"}>
          Continue to sign in
        </Link>
      </p>
    );
  return (
    <section className="security-panel">
      <h2>{recovery ? "Reset your password" : "Verify your email"}</h2>
      {error && (
        <p role="alert" className="error-message">
          {error}
        </p>
      )}
      {message && <p role="status">{message}</p>}
      {status?.mfaRequired ? (
        <MfaPanel
          scope={scope}
          status={status}
          onComplete={async () => {
            const r = await fetch(`/api/security?scope=${scope}`, {
              cache: "no-store",
            });
            const d = await r.json();
            if (!r.ok) throw new Error(d.error);
            setStatus(d);
          }}
        />
      ) : recovery && status?.recovery ? (
        <form
          className="checkout-form"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            void run(async () => {
              if (f.get("password") !== f.get("confirm"))
                throw new Error("Passwords do not match.");
              await securityRequest(scope, "update_password", {
                password: f.get("password"),
              });
              setDone(true);
            });
          }}
        >
          <label>
            New password
            <input
              name="password"
              type="password"
              required
              minLength={10}
              maxLength={128}
              autoComplete="new-password"
            />
          </label>
          <label>
            Confirm new password
            <input
              name="confirm"
              type="password"
              required
              minLength={10}
              maxLength={128}
              autoComplete="new-password"
            />
          </label>
          <button disabled={busy} className="button primary">
            Update password
          </button>
        </form>
      ) : (
        <>
          <p>
            {recovery
              ? "Request a password-reset email, then open its link on this computer."
              : "Open the confirmation link in your email on this computer. Check your spam folder if it has not arrived. If your email includes a code, you can enter it below."}
          </p>
          <form
            className="checkout-form"
            onSubmit={(e) => {
              e.preventDefault();
              void run(async () => {
                const d = await securityRequest(
                  scope,
                  recovery ? "verify_reset" : "verify_email",
                  { email, code },
                );
                if (recovery || d.mfaRequired) setStatus(d);
                else if (onComplete) await onComplete();
                else setDone(true);
              });
            }}
          >
            <label>
              Email address
              <input
                type="email"
                required
                maxLength={254}
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
            <button
              type="button"
              className="button outline"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  const d = await securityRequest(
                    scope,
                    recovery ? "send_reset" : "resend_signup",
                    { email },
                  );
                  setMessage(d.message);
                })
              }
            >
              {recovery ? "Send reset email" : "Resend verification email"}
            </button>
            <label>
              Email verification code
              <input
                required
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6,10}"
                minLength={6}
                maxLength={10}
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
            </label>
            <button className="button primary" disabled={busy}>
              {busy ? "Verifying…" : "Verify email code"}
            </button>
          </form>
        </>
      )}
    </section>
  );
}
