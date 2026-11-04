"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
export type SecurityStatus = {
  local?: boolean;
  mfaRequired?: boolean;
  needsEnrollment?: boolean;
  recovery?: boolean;
  factors?: { id: string; name: string }[];
};
type Scope = "customer" | "staff";
export async function securityRequest(
  scope: Scope,
  action: string,
  input: Record<string, unknown> = {},
) {
  const response = await fetch("/api/security", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...input, scope, action }),
  });
  const data = await response.json();
  if (!response.ok)
    throw new Error(data.error || "Unable to complete this request.");
  return data;
}
export function MfaPanel({
  scope,
  status,
  onComplete,
  onCancel,
}: {
  scope: Scope;
  status: SecurityStatus;
  onComplete: () => void | Promise<void>;
  onCancel?: () => void | Promise<void>;
}) {
  const [enrollment, setEnrollment] = useState<{
    id: string;
    qrCode: string;
    secret: string;
  } | null>(null);
  const [factorId, setFactorId] = useState(status.factors?.[0]?.id || "");
  const [code, setCode] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  async function run(operation: () => Promise<void>) {
    setError("");
    setBusy(true);
    try {
      await operation();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="security-panel" aria-label="Two-factor authentication">
      <h2>
        {status.needsEnrollment
          ? "Set up your authenticator"
          : "Two-factor verification"}
      </h2>
      <p>
        {scope === "staff"
          ? "An authenticator app is required to protect the business dashboard."
          : "Use an authenticator app to add another layer of protection to your account."}
      </p>
      {error && (
        <p role="alert" className="error-message">
          {error}
        </p>
      )}
      {status.needsEnrollment && !enrollment ? (
        <button
          className="button primary"
          disabled={busy}
          onClick={() =>
            void run(async () => {
              setEnrollment(await securityRequest(scope, "enroll"));
            })
          }
        >
          Set up authenticator
        </button>
      ) : (
        <>
          {enrollment && (
            <div>
              <p>
                Scan this code in your authenticator app, then enter its
                six-digit code below. Keep the setup key private.
              </p>
              <img
                width="220"
                height="220"
                alt="Authenticator setup QR code"
                src={
                  enrollment.qrCode.startsWith("data:image/")
                    ? enrollment.qrCode
                    : `data:image/svg+xml;charset=utf-8,${encodeURIComponent(enrollment.qrCode)}`
                }
              />
              <details>
                <summary>Enter a setup key instead</summary>
                <code className="setup-key">{enrollment.secret}</code>
              </details>
            </div>
          )}
          <form
            className="checkout-form"
            onSubmit={(e) => {
              e.preventDefault();
              void run(async () => {
                await securityRequest(scope, "verify_mfa", {
                  factorId: enrollment?.id || factorId,
                  code,
                });
                setCode("");
                setEnrollment(null);
                await onComplete();
              });
            }}
          >
            {!enrollment && (status.factors?.length || 0) > 1 && (
              <label>
                Authenticator
                <select
                  value={factorId}
                  onChange={(e) => setFactorId(e.target.value)}
                >
                  {status.factors!.map((f) => (
                    <option value={f.id} key={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label>
              Authenticator code
              <input
                value={code}
                onChange={(e) => setCode(e.target.value)}
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                minLength={6}
                maxLength={6}
                required
              />
            </label>
            <button className="button primary" disabled={busy}>
              {busy ? "Verifying…" : "Verify authenticator"}
            </button>
          </form>
        </>
      )}
      {onCancel && (
        <button
          className="button outline"
          disabled={busy}
          onClick={() =>
            void run(async () => {
              if (enrollment)
                await securityRequest(scope, "cancel_enrollment", {
                  factorId: enrollment.id,
                });
              await onCancel();
            })
          }
        >
          Cancel
        </button>
      )}
      <p>
        Keep access to your authenticator. If you lose it, contact the store
        owner for a verified account recovery.
      </p>
    </section>
  );
}
export function AccountSecurity({ scope = "customer" }: { scope?: Scope }) {
  const [status, setStatus] = useState<SecurityStatus | null>(null),
    [error, setError] = useState(""),
    [editing, setEditing] = useState(false),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  async function load() {
    const response = await fetch(`/api/security?scope=${scope}`, {
      cache: "no-store",
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error);
    setStatus(data);
  }
  useEffect(() => {
    void load().catch((e) => setError(e.message));
  }, [scope]);
  if (status?.local) return null;
  return (
    <section className="security-panel">
      <h2>Account security</h2>
      {error && (
        <p role="alert" className="error-message">
          {error}
        </p>
      )}
      {message && <p role="status">{message}</p>}
      {!status ? (
        <p>Loading security settings…</p>
      ) : editing || status.mfaRequired ? (
        <MfaPanel
          scope={scope}
          status={status}
          onComplete={async () => {
            await load();
            setEditing(false);
            setMessage("Two-factor authentication is enabled.");
          }}
          onCancel={async () => {
            await load();
            setEditing(false);
          }}
        />
      ) : (
        <>
          <p>
            Two-factor authentication:{" "}
            <strong>
              {status.factors?.length ? "Enabled" : "Not enabled"}
            </strong>
          </p>
          {!status.factors?.length && (
            <button className="button outline" onClick={() => setEditing(true)}>
              Enable two-factor authentication
            </button>
          )}
          {scope === "customer" &&
            status.factors?.map((f) => (
              <button
                key={f.id}
                className="button outline"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  setError("");
                  try {
                    await securityRequest(scope, "unenroll", {
                      factorId: f.id,
                    });
                    await load();
                    setMessage("Authenticator removed.");
                  } catch (e) {
                    setError((e as Error).message);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Remove {f.name}
              </button>
            ))}
          <p>
            <Link href={`/account/recover?scope=${scope}`}>Reset password</Link>
          </p>
        </>
      )}
    </section>
  );
}
