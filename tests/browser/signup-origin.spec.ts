import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";

for (const host of ["localhost", "127.0.0.1"]) {
  test(`signup and sign-in work from ${host} without overriding Origin`, async ({
    page,
  }) => {
    const origin = `http://${host}:${new URL(process.env.TEST_BASE_URL!).port}`;
    const catalog = await page.request.get(`${origin}/api/catalog`);
    expect((await catalog.json()).mode).toBe("development");
    await page.context().setExtraHTTPHeaders({
      "x-forwarded-for": "origin-regression-" + randomUUID(),
    });
    const email = `origin-${randomUUID()}@example.com`;
    const password = `Test-${randomUUID()}`;
    await page.goto(`${origin}/account`);
    await page
      .getByRole("button", { name: "Create account", exact: true })
      .click();
    await page
      .getByLabel("Full name", { exact: true })
      .fill("Origin Test Customer");
    await page.getByLabel("Email address", { exact: true }).fill(email);
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByLabel("Confirm password", { exact: true }).fill(password);
    const response = page.waitForResponse(
      (r) =>
        r.url().endsWith("/api/customer") && r.request().method() === "POST",
    );
    await page
      .locator("form")
      .getByRole("button", { name: "Create account", exact: true })
      .click();
    const created = await response;
    expect(await created.request().headerValue("origin")).toBe(origin);
    expect(created.status()).toBe(200);
    await expect(
      page.getByRole("heading", { name: "Welcome back." }),
    ).toBeVisible();
    await expect(page.getByRole("main").getByRole("alert")).toHaveCount(0);
    await page.reload();
    await expect(
      page.getByRole("heading", { name: "Welcome back." }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Sign out", exact: true }).click();
    await page.getByLabel("Email address", { exact: true }).fill(email);
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page
      .locator("form")
      .getByRole("button", { name: "Sign in", exact: true })
      .click();
    await expect(
      page.getByRole("heading", { name: "Welcome back." }),
    ).toBeVisible();
    await page.screenshot({
      path: `artifacts/signup-${host}.png`,
      fullPage: true,
    });
    await page.getByRole("button", { name: "Sign out", exact: true }).click();
  });
}
