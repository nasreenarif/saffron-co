import { getCustomerIdentity } from "@/lib/customer-auth";
import { rpc, supabase } from "@/lib/supabase";
import {
  checkOrigin,
  errorResponse,
  HttpError,
  rateLimit,
  readJson,
} from "@/lib/security";

export const dynamic = "force-dynamic";

type CustomerAddress = {
  id: string;
  label: string;
  recipient_name: string;
  phone: string;
  address: string;
  city: string;
  is_default: boolean;
  created_at: string;
};

function normalizeAddress(input: unknown) {
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw new HttpError("Enter delivery address details.", 400);
  const record = input as Record<string, unknown>;
  const value = (key: string) =>
    typeof record[key] === "string" ? record[key].trim() : "";
  const phone = value("phone").replace(/[\s()-]/g, "");
  if (
    value("label").length < 1 ||
    value("label").length > 40 ||
    value("recipientName").length < 2 ||
    value("recipientName").length > 80 ||
    !/^(\+92|0)3\d{9}$/.test(phone) ||
    value("address").length < 8 ||
    value("address").length > 300 ||
    value("city").length < 2 ||
    value("city").length > 80 ||
    typeof record.isDefault !== "boolean"
  )
    throw new HttpError("Check the delivery address details.", 400);
  const id = record.id;
  if (
    id !== undefined &&
    (typeof id !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        id,
      ))
  )
    throw new HttpError("Choose a valid delivery address.", 400);
  return {
    ...(typeof id === "string" ? { id } : {}),
    label: value("label"),
    recipientName: value("recipientName"),
    phone: phone.startsWith("0") ? `+92${phone.slice(1)}` : phone,
    address: value("address"),
    city: value("city"),
    isDefault: record.isDefault,
  };
}

export async function GET() {
  try {
    const identity = await getCustomerIdentity();
    if (!identity)
      throw new HttpError("Sign in to view your saved addresses.", 401);
    const addresses = await supabase<CustomerAddress[]>(
      `/rest/v1/customer_addresses?customer_id=eq.${encodeURIComponent(identity.id)}&select=id,label,recipient_name,phone,address,city,is_default,created_at&order=is_default.desc,created_at.asc`,
    );
    return Response.json(
      {
        addresses: addresses.map((address) => ({
          id: address.id,
          label: address.label,
          recipientName: address.recipient_name,
          phone: address.phone,
          address: address.address,
          city: address.city,
          isDefault: address.is_default,
          createdAt: address.created_at,
        })),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    checkOrigin(request, true);
    const identity = await getCustomerIdentity();
    if (!identity)
      throw new HttpError("Sign in to save delivery addresses.", 401);
    await rateLimit(request, "customer-addresses", 30);
    const body = await readJson(request, 5000);
    const address = normalizeAddress(body);
    const saved = await rpc<CustomerAddress>("save_customer_address", {
      p_customer_id: identity.id,
      p_address: address,
    });
    return Response.json(
      {
        address: {
          id: saved.id,
          label: saved.label,
          recipientName: saved.recipient_name,
          phone: saved.phone,
          address: saved.address,
          city: saved.city,
          isDefault: saved.is_default,
          createdAt: saved.created_at,
        },
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(request: Request) {
  try {
    checkOrigin(request, true);
    const identity = await getCustomerIdentity();
    if (!identity)
      throw new HttpError("Sign in to remove delivery addresses.", 401);
    await rateLimit(request, "customer-addresses", 30);
    const body = await readJson(request, 1000);
    const id =
      body && typeof body === "object" && !Array.isArray(body)
        ? (body as Record<string, unknown>).id
        : null;
    if (
      typeof id !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        id,
      )
    )
      throw new HttpError("Choose a valid delivery address.", 400);
    await rpc("delete_customer_address", {
      p_customer_id: identity.id,
      p_address_id: id,
    });
    return Response.json(
      { ok: true },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return errorResponse(error);
  }
}
