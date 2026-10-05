import "server-only";
import { createHash, createHmac } from "node:crypto";
import {
  validateCustomer,
  validateProduct,
  validateSettings,
  defaultSettings,
  type Product,
  type Order,
  type StoreSettings,
  type CartLine,
} from "@saffron/core";
import { supabase, rpc } from "./supabase";
import { launchConfigured } from "./config";
type Variant = {
  id: string;
  label: string;
  price_minor: number;
  stock: number;
  products: {
    id: string;
    slug: string;
    name: string;
    description: string;
    ingredients: string;
    usage: string;
    published: boolean;
    metadata: Partial<Product>;
    categories: { name: Product["category"] };
  };
};
export async function remoteCatalog(all = false): Promise<Product[]> {
  const rows = await supabase<Variant[]>(
    "/rest/v1/variants?select=*,products!inner(*,categories(name))" +
      (all ? "" : "&products.published=eq.true") +
      "&order=id",
  );
  return rows.map((v) => ({
    color: "#dcb98c",
    accent: "#71592e",
    label: "SAFFRON",
    detail: "",
    ...v.products.metadata,
    id: v.id,
    slug: v.products.slug,
    name: v.products.name,
    description: v.products.description,
    category: v.products.categories?.name || "Face wash",
    ingredients: v.products.ingredients || "",
    directions: v.products.usage || "",
    published: v.products.published,
    size: v.label,
    price: v.price_minor,
    stock: v.stock,
  }));
}
export async function remoteSettings(): Promise<StoreSettings> {
  const rows = await supabase<{ value: StoreSettings }[]>(
    "/rest/v1/store_settings?id=eq.1&select=value",
  );
  return { ...defaultSettings, ...rows[0]?.value };
}
type DbOrder = {
  id: string;
  reference: string;
  created_at: string;
  delivery: Order["customer"];
  status: string;
  subtotal_minor: number;
  shipping_minor: number;
  total_minor: number;
  carrier: string;
  tracking_number: string;
  customer_response: "pending" | "confirmed" | "cancelled" | null;
  order_items: {
    variant_id: string;
    product_name: string;
    quantity: number;
    unit_price_minor: number;
  }[];
};
export async function remoteDashboard() {
  const [products, settings, rows, jobs] = await Promise.all([
    remoteCatalog(true),
    remoteSettings(),
    supabase<DbOrder[]>(
      "/rest/v1/orders?select=*,order_items(*)&order=created_at.desc&limit=200",
    ),
    supabase<
      { id: string; status: string; event: string; created_at: string }[]
    >(
      "/rest/v1/notification_jobs?select=id,status,event,created_at&status=neq.sent&order=created_at.desc&limit=100",
    ),
  ]);
  return {
    products,
    settings,
    notifications: jobs,
    orders: rows.map((o) => ({
      id: o.id,
      reference: o.reference,
      createdAt: o.created_at,
      customer: o.delivery,
      status: (o.status[0].toUpperCase() +
        o.status.slice(1)) as Order["status"],
      subtotal: o.subtotal_minor,
      shipping: o.shipping_minor,
      total: o.total_minor,
      carrier: o.carrier,
      trackingNumber: o.tracking_number,
      customerResponse: o.customer_response || undefined,
      paymentMethod: "cod" as const,
      demo: false,
      lines: o.order_items.map((l) => ({
        productId: l.variant_id,
        name: l.product_name,
        quantity: l.quantity,
        unitPrice: l.unit_price_minor,
      })),
    })),
    mode: "production",
    launchConfigured: launchConfigured(),
  };
}
export async function remoteCreateOrder(input: {
  customer: unknown;
  lines: CartLine[];
  idempotencyKey: string;
  expectedTotal?: number;
  customerId?: string;
}) {
  if (!launchConfigured())
    throw new Error("Our store is getting ready. Ordering will open soon.");
  if (!Number.isSafeInteger(input.expectedTotal))
    throw new Error("Refresh checkout to confirm your order total.");
  const customer = validateCustomer(input.customer);
  if (
    typeof input.idempotencyKey !== "string" ||
    !/^[a-zA-Z0-9-]{16,80}$/.test(input.idempotencyKey)
  )
    throw new Error("Refresh checkout and try again.");
  if (
    !Array.isArray(input.lines) ||
    !input.lines.length ||
    input.lines.length > 30
  )
    throw new Error("Please check your bag.");
  const lines = input.lines
    .map((l) => ({ productId: l.productId, quantity: l.quantity }))
    .sort((a, b) => a.productId.localeCompare(b.productId));
  const fingerprint = createHash("sha256")
    .update(
      JSON.stringify({ customer, lines, customerId: input.customerId || null }),
    )
    .digest("hex");
  const trackingToken = createHmac("sha256", process.env.ORDER_TRACKING_SECRET!)
    .update(input.idempotencyKey)
    .digest("hex");
  const result = await rpc<{ reference: string; total: number }>(
    "place_cod_order",
    {
      p_customer: customer,
      p_lines: lines,
      p_key: input.idempotencyKey,
      p_fingerprint: fingerprint,
      p_expected_total: input.expectedTotal,
      p_tracking_hash: createHash("sha256").update(trackingToken).digest("hex"),
      p_customer_id: input.customerId || null,
    },
  );
  return { ...result, demo: false, trackingToken };
}
export async function remoteUpdateProduct(input: Product, actor: string) {
  const p = validateProduct(input);
  await rpc("save_product", { p_product: p, p_actor: actor });
  return p;
}
export async function remoteUpdateOrder(
  input: {
    id: string;
    status: string;
    carrier?: string;
    trackingNumber?: string;
  },
  actor: string,
) {
  if (
    (input.carrier?.length || 0) > 100 ||
    (input.trackingNumber?.length || 0) > 150
  )
    throw new Error("Tracking details are too long.");
  const confirming = input.status.toLowerCase() === "confirmed";
  const actionSecret = process.env.WHATSAPP_ACTION_SECRET;
  if (confirming && !actionSecret)
    throw new Error("Order confirmation is not configured.");
  const actionToken = (action: "confirm" | "cancel") =>
    createHmac("sha256", actionSecret!)
      .update(`${input.id}:${action}`)
      .digest("hex");
  const confirmToken = confirming ? actionToken("confirm") : "";
  const cancelToken = confirming ? actionToken("cancel") : "";
  return rpc("change_order_status_secure", {
    p_id: input.id,
    p_status: input.status.toLowerCase(),
    p_carrier: input.carrier || "",
    p_tracking: input.trackingNumber || "",
    p_actor: actor,
    p_confirm_hash: confirming
      ? createHash("sha256").update(confirmToken).digest("hex")
      : null,
    p_cancel_hash: confirming
      ? createHash("sha256").update(cancelToken).digest("hex")
      : null,
  });
}
export async function remoteUpdateSettings(input: unknown, actor: string) {
  const settings = validateSettings(input);
  await rpc("save_store_settings", { p_settings: settings, p_actor: actor });
  return settings;
}
export async function remoteTrack(reference: string, token: string) {
  const rows = await supabase<
    {
      reference: string;
      status: string;
      created_at: string;
      carrier: string;
      tracking_number: string;
    }[]
  >(
    `/rest/v1/orders?reference=eq.${encodeURIComponent(reference)}&tracking_hash=eq.${createHash("sha256").update(token).digest("hex")}&select=reference,status,created_at,carrier,tracking_number`,
  );
  if (!rows[0]) throw new Error("Order not found. Check your tracking link.");
  return rows[0];
}
