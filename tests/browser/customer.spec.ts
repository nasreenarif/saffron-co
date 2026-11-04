import { type Page } from "@playwright/test";
import { test, expect, baseURL as base } from "./fixtures";
import { randomUUID } from "node:crypto";

const address = {
  name: "Delivery Recipient",
  email: "unused@example.com",
  country: "PK",
  address: "123 Fictional Street",
  addressLine2: "Unit 2",
  city: "Lahore",
  region: "Punjab",
  postalCode: "54000",
  phone: "03001234567",
};
const credentials = () => ({
  name: "Account Holder",
  email: `browser-${randomUUID()}@example.com`,
  password: `Test-${randomUUID()}`,
});
let errors: string[];
test.beforeEach(async ({ page }) => {
  const catalog = await page.request.get("/api/catalog");
  expect(
    (await catalog.json()).mode,
    "Tests must only run on the local development store",
  ).toBe("development");
  // Isolate test rate-limit buckets from the user's browser.
  await page
    .context()
    .setExtraHTTPHeaders({ "x-forwarded-for": `browser-test-${randomUUID()}` });
  errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (msg) => {
    if (/hydrat|server rendered HTML/i.test(msg.text()))
      errors.push(msg.text());
  });
});
test.afterEach(() =>
  expect(errors, "No client exceptions or hydration mismatches").toEqual([]),
);
async function signup(page: Page) {
  const account = credentials();
  const response = await page.request.post("/api/customer", {
    headers: { Origin: base },
    data: { action: "signup", ...account },
  });
  expect(response.ok()).toBeTruthy();
  return account;
}
async function saveAddress(page: Page) {
  const response = await page.request.put("/api/customer", {
    headers: { Origin: base },
    data: address,
  });
  expect(response.ok()).toBeTruthy();
}
async function fillAddress(page: Page) {
  await page
    .getByRole("combobox", { name: "Country", exact: true })
    .selectOption("PK");
  await page
    .getByLabel("Street address", { exact: true })
    .fill(address.address);
  await page
    .getByLabel("Apartment, suite, building (optional)")
    .fill(address.addressLine2);
  await page.getByLabel("City", { exact: true }).fill(address.city);
  await page
    .getByRole("combobox", { name: "Province / territory", exact: true })
    .selectOption("Punjab");
  await page.getByLabel("Postal code (optional)").fill(address.postalCode);
  await page.getByLabel("Full name", { exact: true }).fill(address.name);
  await page.getByLabel("Phone number", { exact: true }).fill(address.phone);
}
async function bag(page: Page) {
  const data = await (await page.request.get("/api/catalog")).json();
  const product = data.products.find(
    (p: { stock: number; published?: boolean }) =>
      p.stock > 0 && p.published !== false,
  );
  expect(product).toBeTruthy();
  await page.addInitScript(
    (productId) =>
      localStorage.setItem(
        "saffron-bag",
        JSON.stringify([{ productId, quantity: 1 }]),
      ),
    product.id,
  );
}

test("signup, address save, edit/cancel, reload and sign-in restore the visible address", async ({
  page,
}) => {
  const account = credentials();
  await page.goto("/account");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click();
  await page.getByLabel("Full name", { exact: true }).fill(account.name);
  await page.getByLabel("Email address", { exact: true }).fill(account.email);
  await page.getByLabel("Password", { exact: true }).fill(account.password);
  await page
    .getByLabel("Confirm password", { exact: true })
    .fill("different-test-password");
  await page
    .locator("form")
    .getByRole("button", { name: "Create account", exact: true })
    .click();
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(
    "Passwords do not match.",
  );
  await page
    .getByLabel("Confirm password", { exact: true })
    .fill(account.password);
  await page
    .locator("form")
    .getByRole("button", { name: "Create account", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Welcome back." }),
  ).toBeVisible();
  await fillAddress(page);
  await page.getByRole("button", { name: "Save address", exact: true }).click();
  await expect(page.getByText("Address saved.", { exact: true })).toBeVisible();
  const card = page.getByRole("region", { name: "Saved delivery address" });
  for (const text of [
    address.name,
    address.address,
    "Unit 2",
    "Lahore, Punjab, 54000",
    "Pakistan",
    address.phone,
  ])
    await expect(card).toContainText(text);
  await page.reload();
  await expect(card).toContainText(address.name);
  await page.getByRole("button", { name: "Edit address" }).click();
  await page.getByLabel("City", { exact: true }).fill("Unchanged city");
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(card).toContainText("Lahore");
  await page.getByRole("button", { name: "Edit address" }).click();
  await page
    .getByLabel("Street address", { exact: true })
    .fill("456 Updated Street");
  await page.getByRole("button", { name: "Save address", exact: true }).click();
  await expect(card).toContainText("456 Updated Street");
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: "artifacts/customer-account-desktop.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect
    .poll(() =>
      page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    )
    .toBe(true);
  await page.screenshot({
    path: "artifacts/customer-account-mobile.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(card).toHaveCount(0);
  await page.getByLabel("Email address", { exact: true }).fill(account.email);
  await page.getByLabel("Password", { exact: true }).fill(account.password);
  await page
    .locator("form")
    .getByRole("button", { name: "Sign in", exact: true })
    .click();
  await expect(card).toContainText("456 Updated Street");
});

test("failed save keeps edits and never reports success or overwrites the saved card", async ({
  page,
}) => {
  await signup(page);
  await saveAddress(page);
  await page.goto("/account");
  await page.getByRole("button", { name: "Edit address" }).click();
  await page
    .getByLabel("Street address", { exact: true })
    .fill("Not saved street");
  await page.route("**/api/customer", (route) =>
    route.request().method() === "PUT"
      ? route.fulfill({
          status: 503,
          json: { error: "Temporarily unavailable. Please try again." },
        })
      : route.continue(),
  );
  await page.getByRole("button", { name: "Save address", exact: true }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "Temporarily unavailable",
  );
  await expect(page.getByLabel("Street address", { exact: true })).toHaveValue(
    "Not saved street",
  );
  await expect(page.getByText("Address saved.", { exact: true })).toHaveCount(
    0,
  );
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(
    page.getByRole("region", { name: "Saved delivery address" }),
  ).toContainText(address.address);
});

test("checkout uses the saved recipient and account email; confirmation and order history work", async ({
  page,
  staffApi,
}) => {
  const account = await signup(page);
  await saveAddress(page);
  await bag(page);
  let orderId: string | undefined;
  try {
    await page.goto("/checkout");
    await expect(page.getByLabel("Full name", { exact: true })).toHaveValue(
      address.name,
    );
    await expect(
      page.getByLabel("Street address", { exact: true }),
    ).toHaveValue(address.address);
    await expect(page.getByLabel("Email address", { exact: true })).toHaveValue(
      account.email,
    );
    await expect(
      page.getByLabel("Email address", { exact: true }),
    ).toHaveAttribute("readonly");
    const response = page.waitForResponse(
      (r) => r.url().endsWith("/api/orders") && r.request().method() === "POST",
    );
    await page
      .getByRole("button", { name: "Place order", exact: true })
      .click();
    const created = await response;
    expect(created.status()).toBe(201);
    const order = await created.json();
    const dashboard = await (await staffApi.get("/api/admin")).json();
    orderId = dashboard.orders.find(
      (o: { reference: string }) => o.reference === order.reference,
    )?.id;
    await expect(
      page.getByText(order.reference, { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText(
        "Development order. No email, payment or delivery will be arranged.",
      ),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Track your order", exact: true }).first(),
    ).toHaveAttribute(
      "href",
      `/track#${order.reference}:${order.trackingToken}`,
    );
    await page.goto("/account");
    await expect(
      page.getByRole("heading", { name: order.reference }),
    ).toBeVisible();
  } finally {
    if (orderId)
      expect(
        (
          await staffApi.patch("/api/admin", {
            headers: { Origin: base },
            data: { type: "order", id: orderId, status: "Cancelled" },
          })
        ).ok(),
      ).toBeTruthy();
  }
});

test("country-specific fields persist, but unsupported delivery cannot be ordered", async ({
  page,
}) => {
  await signup(page);
  await page.goto("/account");
  await page
    .getByRole("combobox", { name: "Country", exact: true })
    .selectOption("US");
  await page
    .getByLabel("Street address", { exact: true })
    .fill("123 Fictional Street");
  await page.getByLabel("City", { exact: true }).fill("Norfolk");
  await page.getByLabel("State", { exact: true }).fill("Virginia");
  await page.getByLabel("ZIP code", { exact: true }).fill("23529");
  await page.getByLabel("Phone number", { exact: true }).fill("+12025550123");
  await page.getByRole("button", { name: "Save address", exact: true }).click();
  await expect(
    page.getByRole("region", { name: "Saved delivery address" }),
  ).toContainText("United States");
  await bag(page);
  await page.goto("/checkout");
  await expect(
    page.getByRole("combobox", { name: "Country", exact: true }),
  ).toHaveValue("US");
  await expect(
    page.getByRole("button", { name: "Place order", exact: true }),
  ).toBeDisabled();
  await page
    .getByRole("combobox", { name: "Country", exact: true })
    .selectOption("PK");
  await expect(page.getByLabel("Street address", { exact: true })).toHaveValue(
    "",
  );
  await expect(
    page.getByRole("combobox", { name: "Province / territory", exact: true }),
  ).toHaveValue("");
});

test("checkout account failure offers retry and restores details without an empty editable form", async ({
  page,
}) => {
  await signup(page);
  await saveAddress(page);
  await bag(page);
  await page.route("**/api/customer", (route) =>
    route.fulfill({ status: 503, json: { error: "Unavailable" } }),
  );
  await page.goto("/checkout");
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "Unable to load your delivery details",
  );
  await expect(page.getByLabel("Street address", { exact: true })).toHaveCount(
    0,
  );
  await page.unroute("**/api/customer");
  await page.getByRole("button", { name: "Try again", exact: true }).click();
  await expect(page.getByLabel("Full name", { exact: true })).toHaveValue(
    address.name,
  );
});

test("guest shops from the homepage, places an order and opens its private tracking link", async ({
  page,
  staffApi,
}) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const catalogLoaded = page.waitForResponse(
    (r) => r.url().endsWith("/api/catalog") && r.ok(),
  );
  await page.goto("/shop");
  await catalogLoaded;
  await page
    .getByRole("button", { name: /^Add .* to bag$/ })
    .first()
    .click();
  await page
    .getByRole("button", { name: "Open shopping bag, 1 items" })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("link", { name: "Continue to checkout" })
    .click();
  await page
    .getByRole("combobox", { name: "Country", exact: true })
    .selectOption("PK");
  await page
    .getByLabel("Street address", { exact: true })
    .fill(address.address);
  await page.getByLabel("City", { exact: true }).fill(address.city);
  await page
    .getByRole("combobox", { name: "Province / territory", exact: true })
    .selectOption("Punjab");
  await page
    .getByLabel("Full name", { exact: true })
    .fill("Guest Test Customer");
  await page
    .getByLabel("Email address", { exact: true })
    .fill("guest@example.com");
  await page.getByLabel("Mobile number", { exact: true }).fill(address.phone);
  let orderId: string | undefined;
  try {
    const placed = page.waitForResponse(
      (r) => r.url().endsWith("/api/orders") && r.request().method() === "POST",
    );
    await page
      .getByRole("button", { name: "Place order", exact: true })
      .click();
    const response = await placed;
    expect(response.status()).toBe(201);
    const order = await response.json();
    const dashboard = await (await staffApi.get("/api/admin")).json();
    orderId = dashboard.orders.find(
      (o: { reference: string }) => o.reference === order.reference,
    )?.id;
    await page
      .getByRole("main")
      .getByRole("link", { name: "Track your order", exact: true })
      .click();
    await expect(
      page.getByLabel("Order reference", { exact: true }),
    ).toHaveValue(order.reference);
    await page
      .getByRole("button", { name: "Track order", exact: true })
      .click();
    await expect(
      page.getByRole("heading", { name: order.reference, exact: true }),
    ).toBeVisible();
    await page.goto("/account");
    await expect(
      page.getByRole("heading", { name: "A little closer." }),
    ).toBeVisible();
  } finally {
    if (orderId)
      expect(
        (
          await staffApi.patch("/api/admin", {
            headers: { Origin: base },
            data: { type: "order", id: orderId, status: "Cancelled" },
          })
        ).ok(),
      ).toBeTruthy();
  }
});
