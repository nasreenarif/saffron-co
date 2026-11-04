import { hasDatabase, isLocal } from "@/lib/config";
import { supabase } from "@/lib/supabase";
export const dynamic = "force-dynamic";
export async function GET() {
  try {
    if (!isLocal()) {
      if (!hasDatabase()) throw new Error("Unconfigured");
      const rows = await supabase<{ id: number }[]>(
        "/rest/v1/store_settings?select=id&id=eq.1",
      );
      if (rows.length !== 1) throw new Error("Store missing");
    }
    return Response.json(
      { status: "ok" },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return Response.json(
      { status: "unavailable" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
