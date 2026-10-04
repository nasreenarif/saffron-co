import { track } from "@/lib/store";
import { readJson, rateLimit, errorResponse } from "@/lib/security";
export async function POST(request: Request) {
  try {
    await rateLimit(request, "tracking", 30);
    const { reference, token } = await readJson(request, 1000);
    if (
      typeof reference !== "string" ||
      reference.length > 50 ||
      typeof token !== "string" ||
      token.length < 32 ||
      token.length > 100
    )
      throw new Error("Use your order tracking link.");
    return Response.json(await track(reference, token), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (e) {
    return errorResponse(e);
  }
}
