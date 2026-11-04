import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { baseURL, signInStaff } from "./fixtures";

test("anonymous and forged requests cannot read or mutate admin data", async ({
  page,
}) => {
  for (const url of ["/api/admin", "/api/auth"])
    expect((await page.request.get(url)).status()).toBe(401);
  for (const type of ["settings", "product", "order"])
    expect(
      (
        await page.request.patch("/api/admin", {
          headers: { Origin: baseURL },
          data: { type },
        })
      ).status(),
    ).toBe(401);
  expect(
    (
      await page.request.post("/api/notifications", {
        headers: { Origin: baseURL },
      })
    ).status(),
  ).toBe(401);
  expect(
    (
      await page.request.get("/api/admin", {
        headers: { Cookie: "saffron_session=" + "f".repeat(64) },
      })
    ).status(),
  ).toBe(401);
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/login$/);
  await expect(
    page.getByRole("button", { name: "Sign in", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Dashboard" })).toHaveCount(
    0,
  );
  await page.screenshot({
    path: "artifacts/admin-protected-login.png",
    fullPage: true,
  });
});

test("customer signup, even with the owner's email, never grants staff access", async ({
  page,
  playwright,
}) => {
  const password = "Customer-" + randomUUID();
  const signup = await page.request.post("/api/customer", {
    headers: { Origin: baseURL, "x-forwarded-for": randomUUID() },
    data: {
      action: "signup",
      name: "Customer Test",
      email: process.env.TEST_STAFF_EMAIL,
      password,
    },
  });
  expect(signup.status()).toBe(200);
  expect((await page.request.get("/api/admin")).status()).toBe(401);
  const customer = (await page.context().cookies()).find(
    (cookie) => cookie.name === "saffron_customer",
  )!;
  const attacker = await playwright.request.newContext({
    baseURL,
    extraHTTPHeaders: { Cookie: "saffron_session=" + customer.value },
  });
  expect((await attacker.get("/api/admin")).status()).toBe(401);
  await attacker.dispose();
  expect(
    (
      await page.request.post("/api/auth", {
        headers: { Origin: baseURL },
        data: { email: process.env.TEST_STAFF_EMAIL, password },
      })
    ).status(),
  ).toBe(401);
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/login$/);
});

test("staff login persists, rejects cross-origin changes and logout prevents replay", async ({
  page,
  playwright,
}) => {
  await page.goto("/login");
  await page
    .getByLabel("Email", { exact: true })
    .fill(process.env.TEST_STAFF_EMAIL!);
  await page.getByLabel("Password", { exact: true }).fill("incorrect-password");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "Email or password is incorrect",
  );
  await page
    .getByLabel("Password", { exact: true })
    .fill(process.env.TEST_STAFF_PASSWORD!);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/admin$/);
  await expect(
    page.getByRole("navigation", { name: "Dashboard" }),
  ).toBeVisible();
  const cookie = (await page.context().cookies()).find(
    (cookie) => cookie.name === "saffron_session",
  )!;
  expect(cookie.httpOnly).toBe(true);
  expect(cookie.sameSite).toBe("Strict");
  expect(cookie.expires - Date.now() / 1000).toBeLessThanOrEqual(3600);
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Launch readiness" }),
  ).toBeVisible();
  expect(
    (
      await page.request.patch("/api/admin", {
        headers: { Origin: "https://unrelated.example" },
        data: { type: "settings" },
      })
    ).status(),
  ).toBe(403);
  const replay = await playwright.request.newContext({
    baseURL,
    extraHTTPHeaders: { Cookie: "saffron_session=" + cookie.value },
  });
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(page).toHaveURL(/\/login$/);
  expect((await replay.get("/api/admin")).status()).toBe(401);
  await replay.dispose();
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/login$/);
});

test("protected mutations still work for signed-in staff", async ({
  request,
}) => {
  await signInStaff(request);
  const response = await request.get("/api/admin");
  expect(response.status()).toBe(200);
  const { settings } = await response.json();
  expect(
    (
      await request.patch("/api/admin", {
        headers: { Origin: baseURL },
        data: { type: "settings", settings },
      })
    ).status(),
  ).toBe(200);
  expect(
    (
      await request.delete("/api/auth", { headers: { Origin: baseURL } })
    ).status(),
  ).toBe(200);
});
