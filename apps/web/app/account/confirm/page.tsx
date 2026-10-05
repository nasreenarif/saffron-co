"use client";
import Link from "next/link";
import { useEffect, useState } from "react";

export default function ConfirmAccountPage() {
  const [message, setMessage] = useState("Confirming your email…");
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function confirm() {
      const query = new URLSearchParams(window.location.search);
      const fragment = new URLSearchParams(window.location.hash.slice(1));
      const tokenHash = query.get("token_hash");
      const type = query.get("type");
      const accessToken = fragment.get("access_token");
      if (!tokenHash && !accessToken) {
        setError("This email confirmation link is invalid or has expired.");
        setMessage("");
        return;
      }
      try {
        const response = await fetch("/api/customer-auth", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            tokenHash
              ? { action: "verify", tokenHash, type }
              : { action: "session", accessToken },
          ),
        });
        const body = await response.json();
        if (!response.ok)
          throw new Error(body.error || "Unable to confirm your email.");
        if (active) setMessage("Email confirmed. You’re signed in.");
        window.location.replace("/account");
      } catch (cause) {
        if (active) {
          setError((cause as Error).message);
          setMessage("");
        }
      }
    }
    void confirm();
    return () => {
      active = false;
    };
  }, []);

  return (
    <section className="container page-section account-page">
      <p className="eyebrow">EMAIL CONFIRMATION</p>
      <h1>
        One last <em>step.</em>
      </h1>
      {message && <p role="status">{message}</p>}
      {error && (
        <>
          <p className="error-message" role="alert">
            {error}
          </p>
          <Link className="button primary" href="/account">
            Return to your account
          </Link>
        </>
      )}
    </section>
  );
}
