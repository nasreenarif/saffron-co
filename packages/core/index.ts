import { addressRules } from "./address.ts";
export { countries, addressRules, canDeliver } from "./address.ts";
export type Category = "Face wash" | "Serum";
export type Product = {
  id: string;
  slug: string;
  name: string;
  category: Category;
  description: string;
  detail: string;
  size: string;
  price: number;
  stock: number;
  color: string;
  accent: string;
  label: string;
  sample?: boolean;
  ingredients?: string;
  directions?: string;
  warnings?: string;
  imageUrl?: string;
  approved?: boolean;
  published?: boolean;
};
// All monetary values are integer paisa. These are illustrative products, not approved formulations.
export const products: Product[] = [
  {
    id: "sc-01",
    slug: "daily-cloud-cleanser",
    name: "Daily Cloud Cleanser",
    category: "Face wash",
    description: "A softer start to your everyday ritual.",
    detail:
      "A face wash in our everyday care collection. A simple beginning to your personal ritual.",
    size: "120 ml",
    price: 145000,
    stock: 24,
    color: "#dcb98c",
    accent: "#71592e",
    label: "DAILY CLOUD",
    sample: true,
  },
  {
    id: "sc-02",
    slug: "morning-dew-serum",
    name: "Morning Dew Serum",
    category: "Serum",
    description: "Make a little room for your morning.",
    detail:
      "Morning Dew is part of our serum collection, with a fresh, understated identity.",
    size: "30 ml",
    price: 220000,
    stock: 18,
    color: "#b9c7a7",
    accent: "#42513e",
    label: "MORNING DEW",
    sample: true,
  },
  {
    id: "sc-03",
    slug: "golden-hour-serum",
    name: "Golden Hour Serum",
    category: "Serum",
    description: "Your moment to slow down and glow.",
    detail:
      "Golden Hour brings a warm touch to the Saffron Co. collection. Make a little space for your everyday routine.",
    size: "30 ml",
    price: 260000,
    stock: 12,
    color: "#df9d68",
    accent: "#6b3d23",
    label: "GOLDEN HOUR",
    sample: true,
  },
  {
    id: "sc-04",
    slug: "petal-soft-cleanser",
    name: "Petal Soft Cleanser",
    category: "Face wash",
    description: "A fresh chapter in your daily routine.",
    detail:
      "Petal Soft is part of our face wash collection, presented in a soft rose palette.",
    size: "120 ml",
    price: 165000,
    stock: 20,
    color: "#d2a5a0",
    accent: "#794a47",
    label: "PETAL SOFT",
    sample: true,
  },
  {
    id: "sc-05",
    slug: "evening-pause-serum",
    name: "Evening Pause Serum",
    category: "Serum",
    description: "A small ritual at the end of your day.",
    detail:
      "Evening Pause is part of our serum collection. A little moment for yourself at the end of the day.",
    size: "30 ml",
    price: 240000,
    stock: 10,
    color: "#b9adbd",
    accent: "#5c4c64",
    label: "EVENING PAUSE",
    sample: true,
  },
  {
    id: "sc-06",
    slug: "fresh-start-cleanser",
    name: "Fresh Start Cleanser",
    category: "Face wash",
    description: "Keep the everyday beautifully simple.",
    detail:
      "Fresh Start is part of our face wash collection. Keep your everyday ritual beautifully simple.",
    size: "120 ml",
    price: 150000,
    stock: 16,
    color: "#a6bebc",
    accent: "#385c5b",
    label: "FRESH START",
    sample: true,
  },
];
export const money = (paisa: number) =>
  `Rs. ${new Intl.NumberFormat("en-PK", { minimumFractionDigits: paisa % 100 ? 2 : 0, maximumFractionDigits: 2 }).format(paisa / 100)}`;
export type CartLine = { productId: string; quantity: number };
export type Customer = {
  country?: string;
  addressLine2?: string;
  region?: string;
  postalCode?: string;
  name: string;
  email: string;
  phone: string;
  address: string;
  city: string;
};
export type Order = {
  customerId?: string;
  id: string;
  reference: string;
  createdAt: string;
  customer: Customer;
  lines: {
    productId: string;
    name: string;
    quantity: number;
    unitPrice: number;
  }[];
  subtotal: number;
  shipping: number;
  total: number;
  status: "New" | "Confirmed" | "Dispatched" | "Delivered" | "Cancelled";
  paymentMethod: "cod";
  demo: boolean;
  idempotencyKey: string;
  fingerprint: string;
  trackingNumber?: string;
  carrier?: string;
};
export const orderStatuses = [
  "New",
  "Confirmed",
  "Dispatched",
  "Delivered",
  "Cancelled",
] as const;
export function quote(
  lines: CartLine[],
  catalog: Product[],
  settings: Pick<
    StoreSettings,
    "shippingFee" | "freeShippingThreshold"
  > = defaultSettings,
) {
  if (!Array.isArray(lines) || lines.length === 0 || lines.length > 30)
    throw new Error("Add at least one product to your bag.");
  const seen = new Set<string>();
  const resolved = lines.map((line) => {
    if (!line || typeof line.productId !== "string" || seen.has(line.productId))
      throw new Error("Please refresh your shopping bag.");
    seen.add(line.productId);
    const product = catalog.find((p) => p.id === line.productId);
    if (!product)
      throw new Error("A product in your bag is no longer available.");
    if (
      !Number.isInteger(line.quantity) ||
      line.quantity < 1 ||
      line.quantity > 10
    )
      throw new Error("Choose between 1 and 10 of each product.");
    if (line.quantity > product.stock)
      throw new Error(`${product.name}: only ${product.stock} available.`);
    return {
      productId: product.id,
      name: product.name,
      quantity: line.quantity,
      unitPrice: product.price,
    };
  });
  const subtotal = resolved.reduce(
    (sum, line) => sum + line.unitPrice * line.quantity,
    0,
  );
  const shipping =
    settings.freeShippingThreshold > 0 &&
    subtotal >= settings.freeShippingThreshold
      ? 0
      : settings.shippingFee;
  return { lines: resolved, subtotal, shipping, total: subtotal + shipping };
}
export type StoreSettings = {
  shippingFee: number;
  freeShippingThreshold: number;
  checkoutEnabled: boolean;
  supportEmail: string;
  supportPhone: string;
  deliveryEstimate: string;
  returnsPolicy: string;
  privacyPolicy: string;
  termsPolicy: string;
};
export const defaultSettings: StoreSettings = {
  shippingFee: 25000,
  freeShippingThreshold: 300000,
  checkoutEnabled: false,
  supportEmail: "",
  supportPhone: "",
  deliveryEstimate: "",
  returnsPolicy: "",
  privacyPolicy: "",
  termsPolicy: "",
};
export function validateProduct(input: unknown): Product {
  if (!input || typeof input !== "object")
    throw new Error("Enter product information.");
  const p = input as Product;
  for (const key of [
    "id",
    "slug",
    "name",
    "category",
    "description",
    "detail",
    "size",
    "color",
    "accent",
    "label",
  ] as const)
    if (typeof p[key] !== "string" || p[key].length > 4000)
      throw new Error(`Invalid ${key}.`);
  if (
    !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(p.slug) ||
    p.name.trim().length < 2 ||
    !["Face wash", "Serum"].includes(p.category)
  )
    throw new Error("Enter a valid name, slug and category.");
  if (
    !Number.isSafeInteger(p.price) ||
    p.price < 100 ||
    p.price > 100000000 ||
    !Number.isSafeInteger(p.stock) ||
    p.stock < 0 ||
    p.stock > 100000
  )
    throw new Error("Enter a valid price and stock quantity.");
  if (!/^#[0-9a-f]{6}$/i.test(p.color) || !/^#[0-9a-f]{6}$/i.test(p.accent))
    throw new Error("Choose valid packaging colors.");
  for (const key of [
    "ingredients",
    "directions",
    "warnings",
    "imageUrl",
  ] as const)
    if (
      p[key] !== undefined &&
      (typeof p[key] !== "string" || p[key]!.length > 8000)
    )
      throw new Error(`Invalid ${key}.`);
  for (const key of ["approved", "published"] as const)
    if (p[key] !== undefined && typeof p[key] !== "boolean")
      throw new Error(`Invalid ${key}.`);
  if (p.imageUrl) {
    try {
      const url = new URL(p.imageUrl);
      if (
        url.protocol !== "https:" ||
        !url.hostname ||
        url.username ||
        url.password
      )
        throw new Error();
    } catch {
      throw new Error("Use a valid HTTPS image URL without login details.");
    }
  }
  if (
    p.approved &&
    (!p.ingredients?.trim() || !p.directions?.trim() || !p.warnings?.trim())
  )
    throw new Error(
      "Verified ingredients, directions and warnings are required before approval.",
    );
  return {
    ...p,
    approved: p.approved === true,
    published: p.published !== false,
    sample: false,
  };
}
export function validateSettings(input: unknown): StoreSettings {
  if (!input || typeof input !== "object")
    throw new Error("Enter store settings.");
  const s = { ...(input as StoreSettings) };
  if (typeof s.checkoutEnabled !== "boolean")
    throw new Error("Choose whether ordering is enabled.");
  for (const key of ["shippingFee", "freeShippingThreshold"] as const)
    if (!Number.isSafeInteger(s[key]) || s[key] < 0 || s[key] > 100000000)
      throw new Error("Enter valid delivery charges.");
  for (const key of [
    "supportEmail",
    "supportPhone",
    "deliveryEstimate",
    "returnsPolicy",
    "privacyPolicy",
    "termsPolicy",
  ] as const) {
    if (typeof s[key] !== "string" || s[key].length > 15000)
      throw new Error(`Invalid ${key}.`);
    s[key] = s[key].trim();
  }
  if (s.supportEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.supportEmail))
    throw new Error("Enter a valid support email.");
  if (
    s.checkoutEnabled &&
    (!s.supportEmail ||
      !s.deliveryEstimate ||
      !s.returnsPolicy ||
      !s.privacyPolicy ||
      !s.termsPolicy)
  )
    throw new Error(
      "Complete support, delivery and policies before enabling checkout.",
    );
  return { ...s, checkoutEnabled: s.checkoutEnabled === true };
}
export function validateCustomer(input: unknown): Customer {
  if (!input || typeof input !== "object")
    throw new Error("Enter your delivery details.");
  const record = input as Record<string, unknown>;
  const get = (key: string) =>
    typeof record[key] === "string" ? (record[key] as string).trim() : "";
  const customer = {
    name: get("name"),
    email: get("email"),
    phone: get("phone").replace(/[\s()-]/g, ""),
    address: get("address"),
    city: get("city"),
    country: record.country === undefined ? "PK" : get("country"),
    region: get("region"),
    addressLine2: get("addressLine2"),
    postalCode: get("postalCode"),
  };
  if (customer.name.length < 2 || customer.name.length > 80)
    throw new Error("Enter a name between 2 and 80 characters.");
  if (
    customer.email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customer.email)
  )
    throw new Error("Enter a valid email address.");
  const rules = addressRules(customer.country);
  if (!rules) throw new Error("Select a country.");
  if (record.country !== undefined && rules.regionRequired && !customer.region)
    throw new Error("Enter your " + rules.region.toLowerCase() + ".");
  if (
    customer.region.length > 80 ||
    customer.addressLine2.length > 150 ||
    customer.postalCode.length > 20
  )
    throw new Error("Check your address fields.");
  if (
    rules.regions.length &&
    customer.region &&
    !(rules.regions as readonly string[]).includes(customer.region)
  )
    throw new Error("Choose a valid region.");
  if (rules.postalRequired && !customer.postalCode)
    throw new Error("Enter your " + rules.postal.toLowerCase() + ".");
  if (
    customer.postalCode &&
    customer.country === "PK" &&
    !/^\d{5}$/.test(customer.postalCode)
  )
    throw new Error("Enter a five-digit postal code.");
  if (
    customer.country === "US" &&
    !/^\d{5}(-\d{4})?$/.test(customer.postalCode)
  )
    throw new Error("Enter a valid ZIP code.");
  if (customer.country !== "PK" && !/^\+[1-9]\d{7,14}$/.test(customer.phone))
    throw new Error("Use an international phone number with its country code.");
  if (customer.country === "PK" && !/^(\+92|0)3\d{9}$/.test(customer.phone))
    throw new Error("Enter a Pakistani mobile number, such as 03001234567.");
  if (customer.address.length < 8 || customer.address.length > 300)
    throw new Error("Enter your complete street address.");
  if (customer.city.length < 2 || customer.city.length > 80)
    throw new Error("Enter your city.");
  return customer;
}
