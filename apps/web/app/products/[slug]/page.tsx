import { notFound } from "next/navigation";
import { catalog } from "@/lib/store";
export const dynamic = "force-dynamic";
import { Shell } from "@/components/shell";
import { ProductDetail } from "@/components/catalog";
export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  return {
    title: (await catalog()).find((p) => p.slug === slug)?.name || "Product",
  };
}
export default async function ProductPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  if (!(await catalog()).some((p) => p.slug === slug && p.published !== false))
    notFound();
  return (
    <Shell>
      <div className="container page-section">
        <ProductDetail slug={slug} />
      </div>
    </Shell>
  );
}
