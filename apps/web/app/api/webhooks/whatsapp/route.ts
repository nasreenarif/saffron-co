import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { rpc } from "@/lib/supabase";
import { HttpError, errorResponse } from "@/lib/security";

type RecordValue = Record<string, unknown>;
type OrderResponse = {
  duplicate: boolean;
  response?: string;
  reference?: string;
};

function record(value: unknown): RecordValue | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as RecordValue)
    : null;
}

function constantEqual(left: string, right: string) {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

function whatsappNumber(value: string) {
  let digits = value.replace(/\D/g, "");
  if (digits.startsWith("0")) digits = `92${digits.slice(1)}`;
  if (!/^92\d{10}$/.test(digits))
    throw new HttpError("The message sender has an invalid phone number.", 400);
  return digits;
}

async function sendReply(to: string, body: string) {
  const accessToken = process.env.META_WHATSAPP_ACCESS_TOKEN;
  const phoneNumberId = process.env.META_WHATSAPP_PHONE_NUMBER_ID;
  const apiVersion = process.env.META_WHATSAPP_GRAPH_API_VERSION;
  if (!accessToken || !phoneNumberId || !apiVersion)
    throw new HttpError("WhatsApp replies are not configured.", 503);
  const response = await fetch(
    `https://graph.facebook.com/${apiVersion}/${encodeURIComponent(phoneNumberId)}/messages`,
    {
      method: "POST",
      signal: AbortSignal.timeout(12000),
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to,
        type: "text",
        text: { body },
      }),
    },
  );
  if (!response.ok)
    throw new HttpError("WhatsApp could not send the order response.", 503);
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const expected = process.env.META_WHATSAPP_VERIFY_TOKEN || "";
  const mode = url.searchParams.get("hub.mode") || "";
  const token = url.searchParams.get("hub.verify_token") || "";
  const challenge = url.searchParams.get("hub.challenge") || "";
  if (
    mode !== "subscribe" ||
    !expected ||
    !constantEqual(token, expected) ||
    challenge.length > 200
  )
    return new Response("Forbidden", { status: 403 });
  return new Response(challenge, {
    headers: { "Content-Type": "text/plain", "Cache-Control": "no-store" },
  });
}

export async function POST(request: Request) {
  try {
    const secret = process.env.META_WHATSAPP_APP_SECRET || "";
    const signature = request.headers.get("x-hub-signature-256") || "";
    if (!secret || !/^sha256=[0-9a-f]{64}$/i.test(signature))
      throw new HttpError("Invalid webhook signature.", 401);
    const raw = await request.text();
    if (raw.length > 1_000_000)
      throw new HttpError("Webhook request is too large.", 413);
    const expected = `sha256=${createHmac("sha256", secret).update(raw).digest("hex")}`;
    if (!constantEqual(signature.toLowerCase(), expected))
      throw new HttpError("Invalid webhook signature.", 401);

    let payload: unknown;
    try {
      payload = JSON.parse(raw);
    } catch {
      throw new HttpError("Invalid webhook payload.", 400);
    }
    const root = record(payload);
    const entries = Array.isArray(root?.entry) ? root.entry : [];
    for (const entryValue of entries) {
      const entry = record(entryValue);
      const changes = Array.isArray(entry?.changes) ? entry.changes : [];
      for (const changeValue of changes) {
        const change = record(changeValue);
        const value = record(change?.value);
        const messages = Array.isArray(value?.messages) ? value.messages : [];
        for (const messageValue of messages) {
          const message = record(messageValue);
          if (!message || typeof message.from !== "string") continue;
          const interactive = record(message.interactive);
          const buttonReply = record(interactive?.button_reply);
          const button = record(message.button);
          const buttonPayload =
            (typeof buttonReply?.id === "string" && buttonReply.id) ||
            (typeof button?.payload === "string" && button.payload);
          if (typeof buttonPayload !== "string") continue;
          const match =
            /^(confirm|cancel):([0-9a-f-]{36}):([0-9a-f]{64})$/i.exec(
              buttonPayload,
            );
          if (
            !match ||
            typeof message.id !== "string" ||
            message.id.length > 200
          )
            continue;
          const [, action, orderId, token] = match;
          const actionSecret = process.env.WHATSAPP_ACTION_SECRET || "";
          if (!actionSecret)
            throw new HttpError("Order responses are unavailable.", 503);
          const expectedToken = createHmac("sha256", actionSecret)
            .update(`${orderId}:${action}`)
            .digest("hex");
          if (!constantEqual(token.toLowerCase(), expectedToken)) {
            console.error(
              "Rejected WhatsApp order response with invalid action token.",
            );
            continue;
          }
          const result = await rpc<OrderResponse>("respond_to_order", {
            p_message_id: message.id,
            p_order_id: orderId,
            p_action: action.toLowerCase(),
            p_phone: whatsappNumber(message.from),
            p_token_hash: createHash("sha256").update(token).digest("hex"),
          });
          if (!result.duplicate) {
            await sendReply(
              whatsappNumber(message.from),
              result.response === "confirm"
                ? `Thank you. Order ${result.reference} is confirmed.`
                : `Your order ${result.reference} has been cancelled.`,
            );
          }
        }
      }
    }
    return Response.json(
      { received: true },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return errorResponse(error);
  }
}
