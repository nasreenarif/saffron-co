import { promises as fs } from "node:fs";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import {
  products,
  quote,
  validateCustomer,
  validateProduct,
  validateSettings,
  defaultSettings,
  orderStatuses,
  type Product,
  type Order,
  type CartLine,
  type StoreSettings,
} from "@saffron/core";
type Store = {
  products: Product[];
  orders: (Order & { trackingToken?: string })[];
  settings?: StoreSettings;
};
const file = path.join(
  process.env.SAFFRON_DATA_DIR || path.join(process.cwd(), ".data"),
  "preview-store.json",
);
let queue: Promise<unknown> = Promise.resolve();
export function requirePreview() {
  if (
    process.env.SAFFRON_DEMO_MODE !== "true" ||
    process.env.NODE_ENV === "production"
  )
    throw new Error(
      "The local preview is not enabled. Production storage and authentication must be configured before launch.",
    );
}
async function read(): Promise<Store> {
  try {
    const state: Store = JSON.parse(await fs.readFile(file, "utf8"));
    state.products = state.products.map((p) => {
      const seed = products.find((s) => s.id === p.id);
      return p.sample && seed ? { ...p, detail: seed.detail } : p;
    });
    return state;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    return { products: structuredClone(products), orders: [] };
  }
}
async function transaction<T>(fn: (s: Store) => T): Promise<T> {
  requirePreview();
  const operation = queue.then(async () => {
    const state = await read();
    const result = fn(state);
    await fs.mkdir(path.dirname(file), { recursive: true });
    const temporary = file + ".tmp";
    await fs.writeFile(temporary, JSON.stringify(state, null, 2));
    await fs.rename(temporary, file);
    return result;
  });
  queue = operation.catch(() => {});
  return operation;
}
export async function catalog() {
  if (
    process.env.SAFFRON_DEMO_MODE !== "true" ||
    process.env.NODE_ENV === "production"
  )
    return products;
  await queue;
  return (await read()).products.filter((p) => p.published !== false);
}
export async function settings() {
  requirePreview();
  await queue;
  return { ...defaultSettings, ...(await read()).settings };
}
export async function dashboard() {
  requirePreview();
  await queue;
  const state = await read();
  return {
    mode: "development",
    notifications: [],
    launchConfigured: false,
    settings: { ...defaultSettings, ...state.settings },
    products: state.products,
    orders: state.orders.map(
      ({ fingerprint, idempotencyKey, trackingToken, ...order }) => order,
    ),
  };
}
export async function createOrder(input: {
  customer: unknown;
  lines: CartLine[];
  idempotencyKey: string;
  expectedTotal?: number;
  customerId?: string;
}) {
  requirePreview();
  const customer = validateCustomer(input.customer);
  if (customer.country !== "PK")
    throw new Error("Delivery is currently available in Pakistan only.");
  if (
    typeof input.idempotencyKey !== "string" ||
    !/^[a-zA-Z0-9-]{16,80}$/.test(input.idempotencyKey)
  )
    throw new Error("Refresh checkout and try again.");
  const fingerprint = createHash("sha256")
    .update(
      JSON.stringify({
        customer,
        customerId: input.customerId || null,
        lines: input.lines,
      }),
    )
    .digest("hex");
  return transaction((state) => {
    const existing = state.orders.find(
      (o) => o.idempotencyKey === input.idempotencyKey,
    );
    if (existing) {
      if (existing.fingerprint !== fingerprint)
        throw new Error("Your checkout changed. Please start a new checkout.");
      return {
        reference: existing.reference,
        total: existing.total,
        demo: true,
        trackingToken: existing.trackingToken,
      };
    }
    const totals = quote(
      input.lines,
      state.products.filter((p) => p.published !== false),
      state.settings || defaultSettings,
    );
    if (
      input.expectedTotal !== undefined &&
      input.expectedTotal !== totals.total
    )
      throw new Error(
        "Prices or delivery charges changed. Review your updated total and try again.",
      );
    const id = randomUUID();
    const order: Order & { trackingToken: string } = {
      id,
      reference: "SC-" + id.slice(0, 8).toUpperCase(),
      createdAt: new Date().toISOString(),
      customer,
      ...totals,
      customerId: input.customerId,
      status: "New",
      paymentMethod: "cod",
      demo: true,
      idempotencyKey: input.idempotencyKey,
      fingerprint,
      trackingToken: randomUUID() + randomUUID(),
    };
    for (const line of order.lines)
      state.products.find((p) => p.id === line.productId)!.stock -=
        line.quantity;
    state.orders.unshift(order);
    return {
      reference: order.reference,
      total: order.total,
      demo: true,
      trackingToken: order.trackingToken,
    };
  });
}
export async function updateProduct(
  input: Product & { expectedStock?: number },
) {
  return transaction((state) => {
    const old = state.products.find((p) => p.id === input.id);
    if (
      old &&
      (!Number.isSafeInteger(input.expectedStock) ||
        old.stock !== input.expectedStock)
    )
      throw new Error(
        "Product stock changed or this editor is out of date. Refresh the dashboard and reopen the product before saving.",
      );
    const { expectedStock, ...values } = input;
    const product = validateProduct({ ...old, ...values });
    if (
      state.products.some((p) => p.slug === product.slug && p.id !== product.id)
    )
      throw new Error("That product address is already in use.");
    if (old) Object.assign(old, product);
    else state.products.push(product);
    return product;
  });
}
export async function updateSettings(input: StoreSettings) {
  return transaction((state) => {
    state.settings = validateSettings(input);
    return state.settings;
  });
}
export async function track(reference: string, token: string) {
  requirePreview();
  const order = (await read()).orders.find(
    (o) => o.reference === reference && o.trackingToken === token,
  );
  if (!order) throw new Error("Order not found. Check your tracking link.");
  return {
    reference: order.reference,
    status: order.status.toLowerCase(),
    created_at: order.createdAt,
    carrier: order.carrier || "",
    tracking_number: order.trackingNumber || "",
  };
}
export async function updateOrder(input: {
  id: string;
  status: Order["status"];
  carrier?: string;
  trackingNumber?: string;
}) {
  return transaction((state) => {
    const order = state.orders.find((o) => o.id === input.id);
    if (!order) throw new Error("Order not found.");
    if (!orderStatuses.includes(input.status))
      throw new Error("Choose a valid status.");
    const transitions: Record<Order["status"], Order["status"][]> = {
      New: ["Confirmed", "Cancelled"],
      Confirmed: ["Dispatched", "Cancelled"],
      Dispatched: ["Delivered"],
      Delivered: [],
      Cancelled: [],
    };
    if (order.status === input.status) return order;
    if (!transitions[order.status].includes(input.status))
      throw new Error("That order status change is not available.");
    if (input.status === "Dispatched") {
      if (
        typeof input.carrier !== "string" ||
        typeof input.trackingNumber !== "string" ||
        !input.carrier.trim() ||
        !input.trackingNumber.trim()
      )
        throw new Error("Enter a courier and tracking number before dispatch.");
      if (input.carrier.length > 100 || input.trackingNumber.length > 150)
        throw new Error("Tracking details are too long.");
      order.carrier = input.carrier.trim();
      order.trackingNumber = input.trackingNumber.trim();
    }
    if (input.status === "Cancelled")
      for (const line of order.lines) {
        const product = state.products.find((p) => p.id === line.productId);
        if (product) product.stock += line.quantity;
      }
    order.status = input.status;
    return order;
  });
}
