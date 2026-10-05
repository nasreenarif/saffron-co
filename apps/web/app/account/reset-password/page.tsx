"use client";
import Link from "next/link";
import { useEffect, useState } from "react";

export default function ResetPasswordPage() {
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    async function verify() {
      const query = new URLSearchParams(window.location.search);
      const fragment = new URLSearchParams(window.location.hash.slice(1));
      const tokenHash = query.get("token_hash");
      const type = query.get("type");
      const accessToken = fragment.get("access_token");
      if (
        (!tokenHash || type !== "recovery") &&
        (!accessToken || fragment.get("type") !== "recovery")
      ) {
        setError("This password reset link is invalid or has expired.");
        return;
      }
      try {
        const response = await fetch("/api/customer-auth", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            tokenHash && type === "recovery"
              ? { action: "verify", tokenHash, type }
              : { action: "session", accessToken },
          ),
        });
        const body = await response.json();
        if (!response.ok)
          throw new Error(body.error || "Unable to verify your reset link.");
        window.history.replaceState({}, "", "/account/reset-password");
        if (active) setReady(true);
      } catch (cause) {
        if (active) setError((cause as Error).message);
      }
    }
    void verify();
    return () => {
      active = false;
    };
  }, []);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const password = String(form.get("password") || "");
    if (password !== form.get("confirmPassword")) {
      setError("The passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      const response = await fetch("/api/customer-auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reset-password", password }),
      });
      const body = await response.json();
      if (!response.ok)
        throw new Error(body.error || "Unable to reset your password.");
      formElement.reset();
      setNotice(body.message || "Your password has been reset.");
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="container page-section account-page">
      <p className="eyebrow">ACCOUNT SECURITY</p>
      <h1>
        Set a new <em>password.</em>
      </h1>
      {ready && !notice && (
        <form className="checkout-form account-form" onSubmit={submit}>
          <label>
            New password (at least 12 characters)
            <input
              name="password"
              type="password"
              autoComplete="new-password"
              minLength={12}
              maxLength={256}
              required
            />
          </label>
          <label>
            Confirm new password
            <input
              name="confirmPassword"
              type="password"
              autoComplete="new-password"
              minLength={12}
              maxLength={256}
              required
            />
          </label>
          {error && (
            <p className="error-message" role="alert">
              {error}
            </p>
          )}
          <button className="button primary full" disabled={busy}>
            {busy ? "Updating…" : "Reset password"}
          </button>
        </form>
      )}
      {!ready && !error && (
        <p role="status">Verifying your secure reset link…</p>
      )}
      {error && (
        <>
          <p className="error-message" role="alert">
            {error}
          </p>
          <Link className="button outline" href="/account">
            Request another reset link
          </Link>
        </>
      )}
      {notice && (
        <>
          <p className="admin-status" role="status">
            {notice}
          </p>
          <Link className="button primary" href="/account">
            Continue to your account
          </Link>
        </>
      )}
    </section>
  );
}
