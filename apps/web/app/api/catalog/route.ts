import { storefront } from "@/lib/store";
export const dynamic = "force-dynamic";
export async function GET() {
  try {
    const data = await storefront();
    return Response.json(
      { ...data, products: data.products.filter((p) => p.published !== false) },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return Response.json(
      { error: "The collection is temporarily unavailable." },
      { status: 503 },
    );
  }
}
