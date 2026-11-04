// UI tests use mocked account endpoints; provider behavior is covered separately.
import { test, expect } from "@playwright/test";
test("signup opens email verification without displaying account data", async ({
  page,
}) => {
  await page.route("**/api/customer", async (route) => {
    const post = route.request().method() === "POST";
    await route.fulfill({
      json: post
        ? { verificationRequired: true, message: "Check your email." }
        : { user: null, local: false },
    });
  });
  await page.route("**/api/security**", async (route) => {
    const post = route.request().method() === "POST";
    await route.fulfill({
      status: post ? 400 : 401,
      json: {
        error: post
          ? "That code is invalid, expired or already used."
          : "Please sign in again.",
      },
    });
  });
  await page.goto("/account");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click();
  await page.getByLabel("Full name", { exact: true }).fill("Test Person");
  await page
    .getByLabel("Email address", { exact: true })
    .fill("test@example.com");
  await page.getByLabel("Password", { exact: true }).fill("Fictional-password");
  await page
    .getByLabel("Confirm password", { exact: true })
    .fill("Fictional-password");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .last()
    .click();
  await expect(
    page.getByRole("heading", { name: "Verify your email" }),
  ).toBeVisible();
  await expect(page.getByLabel("Email address", { exact: true })).toHaveValue(
    "test@example.com",
  );
  await expect(
    page.getByRole("heading", { name: "Saved delivery address" }),
  ).toHaveCount(0);
  await page.getByLabel("Email verification code").fill("000000");
  await page.getByRole("button", { name: "Verify email code" }).click();
  await expect(page.locator(".security-panel [role=alert]")).toContainText(
    "invalid, expired",
  );
  await page.screenshot({
    path: "artifacts/email-verification.png",
    fullPage: true,
  });
});
test("staff sign in stays at MFA until verification and supports cancelling", async ({
  page,
}) => {
  await page.route("**/api/auth", async (route) => {
    const post = route.request().method() === "POST";
    await route.fulfill({
      status: route.request().method() === "GET" ? 401 : 200,
      json: post
        ? {
            mfaRequired: true,
            needsEnrollment: false,
            factors: [{ id: "test-factor", name: "Authenticator app" }],
          }
        : { ok: true },
    });
  });
  await page.route("**/api/security", (route) =>
    route.fulfill({
      status: 400,
      json: { error: "That code is invalid or expired." },
    }),
  );
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill("staff@example.com");
  await page.getByLabel("Password", { exact: true }).fill("Fictional-password");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Two-factor verification" }),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/login$/);
  await page.getByLabel("Authenticator code").fill("000000");
  await page.getByRole("button", { name: "Verify authenticator" }).click();
  await expect(page.locator(".security-panel [role=alert]")).toContainText(
    "invalid",
  );
  await page.screenshot({ path: "artifacts/staff-mfa.png", fullPage: true });
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Sign in", exact: true }),
  ).toBeVisible();
});
test("password recovery requires email code then MFA before showing new password", async ({
  page,
}) => {
  let step = 0;
  const partial = {
    recovery: true,
    mfaRequired: true,
    needsEnrollment: false,
    factors: [{ id: "factor", name: "Authenticator app" }],
  };
  await page.route("**/api/security**", async (route) => {
    if (route.request().method() === "GET")
      return route.fulfill({
        status: step ? 200 : 401,
        json: step ? { ...partial, mfaRequired: false } : { error: "Sign in" },
      });
    const body = route.request().postDataJSON();
    if (body.action === "verify_reset") return route.fulfill({ json: partial });
    if (body.action === "verify_mfa") {
      step++;
      return route.fulfill({ json: { ...partial, mfaRequired: false } });
    }
    return route.fulfill({ json: { message: "Password updated." } });
  });
  await page.goto("/account/recover");
  await page.getByLabel("Email address").fill("test@example.com");
  await page.getByLabel("Email verification code").fill("123456");
  await page.getByRole("button", { name: "Verify email code" }).click();
  await expect(page.getByLabel("New password", { exact: true })).toHaveCount(0);
  await page.getByLabel("Authenticator code").fill("654321");
  await page.getByRole("button", { name: "Verify authenticator" }).click();
  await page
    .getByLabel("New password", { exact: true })
    .fill("Fictional-password");
  await page
    .getByLabel("Confirm new password", { exact: true })
    .fill("Different-password");
  await page.getByRole("button", { name: "Update password" }).click();
  await expect(page.locator(".security-panel [role=alert]")).toContainText(
    "Passwords do not match",
  );
  await page
    .getByLabel("Confirm new password", { exact: true })
    .fill("Fictional-password");
  await page.getByRole("button", { name: "Update password" }).click();
  await expect(page.locator(".account-box [role=status]")).toContainText(
    "Password updated",
  );
});

test("email callback removes tokens from the URL and does not auto-sign in", async ({
  page,
}) => {
  await page.route("**/api/security**", async (route) => {
    expect(route.request().postDataJSON().action).toBe("confirm_email_link");
    await route.fulfill({ json: { verified: true } });
  });
  await page.goto(
    "/account/verify#access_token=fictional-email-token&type=signup",
  );
  await expect(page).toHaveURL(/\/account\/verify$/);
  await expect(page.locator(".account-box [role=status]")).toContainText(
    "Email verified",
  );
  await expect(
    page.getByRole("link", { name: "Continue to sign in" }),
  ).toBeVisible();
});
test("expired email link is cleared and offers a fresh verification email", async ({
  page,
}) => {
  await page.goto("/account/verify#error=access_denied&error_code=otp_expired");
  await expect(page).toHaveURL(/\/account\/verify$/);
  await expect(page.locator(".security-panel [role=alert]")).toContainText(
    "invalid, expired or already used",
  );
  await expect(
    page.getByRole("button", { name: "Resend verification email" }),
  ).toBeVisible();
});
