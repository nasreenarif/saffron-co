import { Shell } from "@/components/shell";
import { settings } from "@/lib/store";
export const dynamic = "force-dynamic";
export const metadata = { title: "Store policies" };
export default async function Policies() {
  const s = await settings();
  return (
    <Shell>
      <section className="container page-section help-page">
        <p className="eyebrow">SHOP WITH CLARITY</p>
        <h1>
          The little
          <br />
          <em>details.</em>
        </h1>
        {[
          ["Delivery", s.deliveryEstimate],
          ["Returns & refunds", s.returnsPolicy],
          ["Privacy", s.privacyPolicy],
          ["Terms of purchase", s.termsPolicy],
        ].map(([title, text]) => (
          <section key={title} className="policy-section">
            <h2>{title}</h2>
            <p style={{ whiteSpace: "pre-wrap" }}>
              {text || "This policy will be published before ordering opens."}
            </p>
          </section>
        ))}
        {s.supportEmail && (
          <p>
            Questions? <a href={"mailto:" + s.supportEmail}>{s.supportEmail}</a>
          </p>
        )}
      </section>
    </Shell>
  );
}
