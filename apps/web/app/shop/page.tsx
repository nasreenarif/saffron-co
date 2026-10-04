import { Shell } from "@/components/shell";
import { Catalog } from "@/components/catalog";
export const metadata = { title: "The collection" };
export default async function Shop({
  searchParams,
}: {
  searchParams: Promise<{ category?: string }>;
}) {
  const { category } = await searchParams;
  return (
    <Shell>
      <div className="container page-section">
        <div className="page-heading">
          <p className="eyebrow">THE SAFFRON CO. COLLECTION</p>
          <h1>
            Your shelf.
            <br />
            <em>Your little ritual.</em>
          </h1>
          <p>Face washes and serums. Find your everyday essential.</p>
        </div>
        <Catalog initialCategory={category} />
      </div>
    </Shell>
  );
}
