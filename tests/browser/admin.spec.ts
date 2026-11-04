import { test, expect, type Page } from "@playwright/test";
import { signInStaff } from "./fixtures";
import {
  products,
  defaultSettings,
  validateProduct,
  validateSettings,
  type Order,
} from "../../packages/core/index.ts";

const fakeOrder: Order = {
  id: "admin-order-1",
  reference: "SC-ADMIN01",
  createdAt: "2026-11-03T12:00:00Z",
  customer: {
    name: "Fictional Customer",
    email: "customer@example.com",
    phone: "03001234567",
    address: "123 Fictional Street",
    addressLine2: "Unit 2",
    country: "PK",
    region: "Punjab",
    city: "Lahore",
    postalCode: "54000",
  },
  lines: [
    {
      productId: products[0].id,
      name: products[0].name,
      quantity: 1,
      unitPrice: products[0].price,
    },
  ],
  subtotal: products[0].price,
  shipping: 25000,
  total: products[0].price + 25000,
  status: "New",
  paymentMethod: "cod",
  demo: true,
  idempotencyKey: "test-key",
  fingerprint: "test-fingerprint",
};

async function workspace(page: Page, mode = "production") {
  await signInStaff(page.request);
  const data = {
    products: structuredClone(products.slice(0, 2)),
    orders: [structuredClone(fakeOrder)],
    settings: { ...defaultSettings },
    mode,
    launchConfigured: false,
    notifications: [{ id: "job-1", event: "confirmation", status: "failed" }],
  };
  const control = {
    getStatus: 200,
    patchStatus: 200,
    queueStatus: 200,
    queueFailed: 0,
    queueDeferred: 0,
    logoutStatus: 200,
    patches: [] as any[],
  };
  await page.route("**/api/catalog", (r) =>
    r.fulfill({
      json: {
        products: data.products.filter((p) => p.published !== false),
        settings: data.settings,
        mode: "development",
      },
    }),
  );
  await page.route("**/api/admin", async (r) => {
    if (r.request().method() === "GET")
      return r.fulfill({
        status: control.getStatus,
        json:
          control.getStatus === 200
            ? data
            : { error: "Workspace unavailable. Please try again." },
      });
    const input = r.request().postDataJSON();
    control.patches.push(input);
    if (control.patchStatus !== 200)
      return r.fulfill({
        status: control.patchStatus,
        json: { error: "The update could not be saved." },
      });
    try {
      if (input.type === "product") {
        const p = validateProduct(input);
        const i = data.products.findIndex((p) => p.id === input.id);
        if (i < 0) data.products.push(p);
        else data.products[i] = p;
      } else if (input.type === "settings")
        data.settings = validateSettings(input.settings);
      else if (input.type === "order")
        data.orders = data.orders.map((o) =>
          o.id === input.id
            ? {
                ...o,
                status: input.status,
                carrier: input.carrier,
                trackingNumber: input.trackingNumber,
              }
            : o,
        );
      return r.fulfill({ json: { ok: true } });
    } catch (e) {
      return r.fulfill({ status: 400, json: { error: (e as Error).message } });
    }
  });
  await page.route("**/api/notifications", (r) =>
    r.fulfill({
      status: control.queueStatus,
      json:
        control.queueStatus === 200
          ? {
              sent: 1,
              failed: control.queueFailed,
              deferred: control.queueDeferred,
            }
          : { error: "Email service unavailable." },
    }),
  );
  await page.route("**/api/auth", (r) =>
    r.fulfill({
      status: control.logoutStatus,
      json:
        control.logoutStatus === 200
          ? { ok: true }
          : { error: "Sign out failed." },
    }),
  );
  return { data, control };
}
let errors: string[];
test.beforeEach(({ page }) => {
  errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (msg) => {
    if (/hydrat|server rendered HTML/i.test(msg.text()))
      errors.push(msg.text());
  });
});
test.afterEach(() => expect(errors).toEqual([]));
const nav = (page: Page, name: string) =>
  page
    .getByRole("navigation", { name: "Dashboard" })
    .getByRole("button", { name, exact: true });
const alert = (page: Page) => page.getByRole("main").getByRole("alert");
const success = (page: Page) => page.getByRole("main").getByRole("status");

test("initial failure ends loading and can be retried", async ({ page }) => {
  const { control } = await workspace(page);
  control.getStatus = 503;
  await page.goto("/admin");
  await expect(alert(page)).toContainText("Workspace unavailable");
  await expect(
    page.getByText("Loading your workspace…", { exact: true }),
  ).toHaveCount(0);
  control.getStatus = 200;
  await page
    .getByRole("button", { name: "Refresh dashboard", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Launch readiness" }),
  ).toBeVisible();
  await expect(alert(page)).toHaveCount(0);
});

test("unauthenticated admin requests redirect to staff login", async ({
  page,
}) => {
  const { control } = await workspace(page);
  control.getStatus = 401;
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/login$/);
  await expect(
    page.getByRole("button", { name: "Sign in", exact: true }),
  ).toBeVisible();
});

test("revoked staff access removes previously loaded dashboard data", async ({
  page,
}) => {
  const { control } = await workspace(page);
  await page.goto("/admin");
  await expect(
    page.getByText(fakeOrder.reference, { exact: true }),
  ).toBeVisible();
  control.getStatus = 403;
  await page
    .getByRole("button", { name: "Refresh dashboard", exact: true })
    .click();
  await expect(alert(page)).toBeVisible();
  await expect(
    page.getByText(fakeOrder.reference, { exact: true }),
  ).toHaveCount(0);
});

test("product create, edit, approval validation, zero stock and fractional price", async ({
  page,
}) => {
  const { data, control } = await workspace(page);
  await page.goto("/admin");
  await nav(page, "Products").click();
  await page.getByRole("button", { name: "Add product", exact: true }).click();
  await page
    .getByLabel("Product name", { exact: true })
    .fill("Admin test cleanser");
  await page
    .getByLabel("Product URL slug", { exact: true })
    .fill("admin-test-cleanser");
  await page
    .getByLabel("Short description", { exact: true })
    .fill("Fictional test product.");
  await page.getByLabel("Size", { exact: true }).fill("100 ml");
  await page
    .getByRole("textbox", { name: "Full description", exact: true })
    .fill("Description retained after saving.");
  await page.getByLabel("Price (PKR)", { exact: true }).fill("1234.50");
  await page.getByLabel("Stock", { exact: true }).fill("0");
  await page
    .getByRole("checkbox", {
      name: "Product details verified against the supplier label",
    })
    .check();
  await page.getByRole("button", { name: "Save product", exact: true }).click();
  await expect(alert(page)).toContainText("Verified ingredients");
  await expect(success(page)).toHaveCount(0);
  await page
    .getByRole("checkbox", {
      name: "Product details verified against the supplier label",
    })
    .uncheck();
  await page.getByRole("button", { name: "Save product", exact: true }).click();
  await expect(success(page)).toHaveText("Saved successfully.");
  const saved = data.products.find((p) => p.slug === "admin-test-cleanser")!;
  expect(saved.price).toBe(123450);
  expect(saved.stock).toBe(0);
  expect(saved.published).toBe(false);
  await page
    .getByRole("button", { name: "Edit Admin test cleanser", exact: true })
    .click();
  await expect(
    page.getByRole("textbox", { name: "Full description", exact: true }),
  ).toHaveValue("Description retained after saving.");
  await page.getByLabel("Stock", { exact: true }).fill("5");
  await page.getByRole("button", { name: "Save product", exact: true }).click();
  await expect(success(page)).toBeVisible();
  expect(control.patches.at(-1).expectedStock).toBe(0);
});

test("failed saves retain product edits and unsaved navigation can be cancelled", async ({
  page,
}) => {
  const { data, control } = await workspace(page);
  control.patchStatus = 503;
  await page.goto("/admin");
  await nav(page, "Products").click();
  await page
    .getByRole("button", { name: `Edit ${data.products[0].name}`, exact: true })
    .click();
  await page.getByLabel("Product name", { exact: true }).fill("Unsaved name");
  await page.getByRole("button", { name: "Save product", exact: true }).click();
  await expect(alert(page)).toContainText("could not be saved");
  await expect(success(page)).toHaveCount(0);
  await expect(page.getByLabel("Product name", { exact: true })).toHaveValue(
    "Unsaved name",
  );
  page.once("dialog", (d) => d.dismiss());
  await nav(page, "Settings").click();
  await expect(page.getByLabel("Product name", { exact: true })).toHaveValue(
    "Unsaved name",
  );
  page.once("dialog", (d) => d.accept());
  await nav(page, "Settings").click();
  await expect(
    page.getByRole("heading", { name: "Delivery, contact & policies" }),
  ).toBeVisible();
});

test("settings display normalized saves and refresh from the server", async ({
  page,
}) => {
  const { data } = await workspace(page);
  await page.goto("/admin");
  await nav(page, "Settings").click();
  await page.getByLabel("Delivery fee (PKR)", { exact: true }).fill("350.50");
  await page
    .getByRole("textbox", { name: "Support email", exact: true })
    .fill(" support@example.com ");
  await page
    .getByRole("button", { name: "Save store settings", exact: true })
    .click();
  await expect(success(page)).toHaveText("Saved successfully.");
  await expect(
    page.getByRole("textbox", { name: "Support email", exact: true }),
  ).toHaveValue("support@example.com");
  expect(data.settings.shippingFee).toBe(35050);
  data.settings.shippingFee = 45000;
  await page
    .getByRole("button", { name: "Refresh dashboard", exact: true })
    .click();
  await expect(
    page.getByLabel("Delivery fee (PKR)", { exact: true }),
  ).toHaveValue("450");
});

test("order search has an empty state and does not hide overview orders", async ({
  page,
}) => {
  await workspace(page);
  await page.goto("/admin");
  await nav(page, "Orders").click();
  await page
    .getByRole("textbox", { name: "Search orders" })
    .fill("nothing-matches");
  await expect(
    page.getByText("No orders match your search.", { exact: true }),
  ).toBeVisible();
  await nav(page, "Overview").click();
  await expect(
    page.getByText(fakeOrder.reference, { exact: true }),
  ).toBeVisible();
});

test("order management requires courier details and stops transitions after delivery", async ({
  page,
}) => {
  const { control } = await workspace(page);
  await page.goto("/admin");
  await nav(page, "Orders").click();
  const order = page
    .locator(".order-list article")
    .filter({ hasText: fakeOrder.reference });
  await order.getByText("Manage order", { exact: true }).click();
  await expect(order).toContainText("Unit 2");
  await expect(order).toContainText("54000");
  await order
    .getByRole("combobox", { name: "Order status" })
    .selectOption("Confirmed");
  await order
    .getByRole("button", { name: "Update order", exact: true })
    .click();
  await expect(order.locator(".order-badge")).toHaveText("Confirmed");
  await order.getByText("Manage order", { exact: true }).click();
  await order
    .getByRole("combobox", { name: "Order status" })
    .selectOption("Dispatched");
  await order
    .getByRole("button", { name: "Update order", exact: true })
    .click();
  expect(control.patches).toHaveLength(1);
  await order.getByLabel("Courier", { exact: true }).fill("Test Courier");
  await order.getByLabel("Tracking number", { exact: true }).fill("TEST-123");
  await order
    .getByRole("button", { name: "Update order", exact: true })
    .click();
  await expect(order.locator(".order-badge")).toHaveText("Dispatched");
  await order.getByText("Manage order", { exact: true }).click();
  await order
    .getByRole("combobox", { name: "Order status" })
    .selectOption("Delivered");
  await order
    .getByRole("button", { name: "Update order", exact: true })
    .click();
  await expect(order.locator(".order-badge")).toHaveText("Delivered");
  await order.getByText("Manage order", { exact: true }).click();
  await expect(
    order.getByRole("button", { name: "Update order", exact: true }),
  ).toBeDisabled();
  await expect(
    order.getByRole("combobox", { name: "Order status" }).locator("option"),
  ).toHaveCount(1);
});

test("queue failures are errors, and retry reports successful delivery separately", async ({
  page,
}) => {
  const { control } = await workspace(page);
  control.queueStatus = 503;
  await page.goto("/admin");
  await page.getByRole("button", { name: "Process pending emails" }).click();
  await expect(alert(page)).toHaveText("Email service unavailable.");
  await expect(success(page)).toHaveCount(0);
  control.queueStatus = 200;
  await page.getByRole("button", { name: "Process pending emails" }).click();
  await expect(success(page)).toHaveText(
    "Emails sent: 1; failed: 0; awaiting confirmation: 0",
  );
  await expect(alert(page)).toHaveCount(0);
});

test("failed sign-out stays on the dashboard and success returns to staff login", async ({
  page,
}) => {
  const { control } = await workspace(page);
  control.logoutStatus = 503;
  await page.goto("/admin");
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(alert(page)).toContainText("Unable to sign out");
  await expect(page).toHaveURL(/\/admin$/);
  control.logoutStatus = 200;
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(page).toHaveURL(/\/login$/);
});

test("failed refresh discards edits only after confirmation and restores last saved settings", async ({
  page,
}) => {
  const { control } = await workspace(page);
  await page.goto("/admin");
  await nav(page, "Settings").click();
  await page.getByLabel("Delivery fee (PKR)", { exact: true }).fill("999");
  control.getStatus = 503;
  page.once("dialog", (d) => d.dismiss());
  await page
    .getByRole("button", { name: "Refresh dashboard", exact: true })
    .click();
  await expect(
    page.getByLabel("Delivery fee (PKR)", { exact: true }),
  ).toHaveValue("999");
  page.once("dialog", (d) => d.accept());
  await page
    .getByRole("button", { name: "Refresh dashboard", exact: true })
    .click();
  await expect(alert(page)).toBeVisible();
  await expect(
    page.getByLabel("Delivery fee (PKR)", { exact: true }),
  ).toHaveValue("250");
});

test("partially failed email batches display a retry warning", async ({
  page,
}) => {
  const { control } = await workspace(page);
  control.queueFailed = 2;
  await page.goto("/admin");
  await page.getByRole("button", { name: "Process pending emails" }).click();
  await expect(success(page)).toHaveText(
    "Emails sent: 1; failed: 2; awaiting confirmation: 0",
  );
  await expect(alert(page)).toContainText("2 email(s) failed");
});

test("in-flight product saves lock navigation and editor controls", async ({
  page,
}) => {
  const { data } = await workspace(page);
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/admin", async (route) => {
    if (route.request().method() === "PATCH") await gate;
    await route.fallback();
  });
  await page.goto("/admin");
  await nav(page, "Products").click();
  await page
    .getByRole("button", { name: `Edit ${data.products[0].name}`, exact: true })
    .click();
  await page.getByLabel("Product name", { exact: true }).fill("Saved name");
  await page.getByRole("button", { name: "Save product", exact: true }).click();
  try {
    await expect(nav(page, "Settings")).toBeDisabled();
    await expect(
      page.getByLabel("Product name", { exact: true }),
    ).toBeDisabled();
    await expect(
      page.getByRole("button", { name: "Cancel", exact: true }),
    ).toBeDisabled();
  } finally {
    release();
  }
  await expect(success(page)).toHaveText("Saved successfully.");
});

test("development workspace signs out and remains usable on mobile", async ({
  page,
}) => {
  await workspace(page, "development");
  await page.goto("/admin");
  await expect(
    page.getByRole("heading", { name: "Launch readiness" }),
  ).toBeVisible();
  await page.screenshot({
    path: "artifacts/admin-overview-desktop.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect
    .poll(() =>
      page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    )
    .toBe(true);
  await page.screenshot({
    path: "artifacts/admin-overview-mobile.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(page).toHaveURL(/\/login$/);
});

test("deferred acknowledgements warn the operator without claiming success", async ({
  page,
}) => {
  const { control } = await workspace(page);
  control.queueDeferred = 1;
  await page.goto("/admin");
  await page.getByRole("button", { name: "Process pending emails" }).click();
  await expect(success(page)).toContainText("awaiting confirmation: 1");
  await expect(alert(page)).toContainText("1 await delivery confirmation");
});
test("real dashboard exposes missing launch inputs on desktop and mobile", async ({
  page,
}) => {
  await signInStaff(page.request);
  await page.goto("/admin");
  await expect(
    page.getByRole("heading", { name: "Launch readiness" }),
  ).toBeVisible();
  await expect(page.locator(".readiness-list li")).toHaveCount(9);
  await expect(
    page.getByText("Action needed · Live website", { exact: true }),
  ).toBeVisible();
  await page.screenshot({
    path: "artifacts/website-readiness-desktop.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(
    page.getByText("Action needed · Live website", { exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "artifacts/website-readiness-mobile.png",
    fullPage: true,
  });
});
