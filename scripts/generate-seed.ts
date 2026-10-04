import { products } from "../packages/core/index.ts";
import { writeFileSync } from "node:fs";
const lines = [
  "-- Optional starter catalog. All products are UNAPPROVED; ordering stays closed.",
  "insert into public.categories(slug,name) values ('face-wash','Face wash'),('serum','Serum') on conflict(slug) do nothing;",
];
for (const [i, product] of products.entries()) {
  const p = {
    ...product,
    id: "00000000-0000-4000-8000-" + String(i + 1).padStart(12, "0"),
    sample: false,
    approved: false,
    published: true,
    ingredients: "",
    directions: "",
    warnings: "",
  };
  const data = JSON.stringify(p).replaceAll("'", "''");
  lines.push(
    `do $$ begin if not exists(select 1 from public.products where slug='${p.slug}') then perform public.save_product('${data}'::jsonb,null);end if;end $$;`,
  );
}
writeFileSync("supabase/seed.sql", lines.join("\n") + "\n");
