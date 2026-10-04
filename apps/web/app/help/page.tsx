import Link from "next/link";
import { Shell } from "@/components/shell";
import { settings } from "@/lib/store";
import { money } from "@saffron/core";
export const dynamic = "force-dynamic";
export const metadata = { title: "A little help" };
export default async function Help() {
  const s = await settings();
  return (
    <Shell>
      <section className="container page-section help-page">
        <p className="eyebrow">A LITTLE HELP</p>
        <h1>
          Good questions.
          <br />
          <em>Simple answers.</em>
        </h1>
        <div className="help-grid">
          <div>
            <p>We're here to help with your everyday essentials.</p>
            {s.supportEmail && (
              <p>
                Email <a href={"mailto:" + s.supportEmail}>{s.supportEmail}</a>
              </p>
            )}
            {s.supportPhone && (
              <p>
                Call <a href={"tel:" + s.supportPhone}>{s.supportPhone}</a>
              </p>
            )}
            <Link className="text-link" href="/track">
              Track your order ↗
            </Link>
          </div>
          <div>
            {[
              [
                "Where do you deliver?",
                s.deliveryEstimate ||
                  "We are preparing to serve customers in Pakistan. Delivery areas and timeframes will be available before ordering opens.",
              ],
              [
                "How much is delivery?",
                `Delivery is ${money(s.shippingFee)}.${s.freeShippingThreshold > 0 ? ` Free delivery on orders of ${money(s.freeShippingThreshold)} or more.` : ""}`,
              ],
              [
                "How can I pay?",
                "Cash on delivery is our initial payment method. Available options are shown at checkout.",
              ],
              [
                "Where can I find ingredient information?",
                "Verified ingredients, directions and precautions appear on each product page when the product is ready for sale.",
              ],
              [
                "Can I return my order?",
                s.returnsPolicy ||
                  "Our return and refund terms will be published before ordering opens.",
              ],
            ].map(([q, a]) => (
              <details key={q}>
                <summary>{q}</summary>
                <p>{a}</p>
              </details>
            ))}
            <Link className="text-link" href="/policies">
              Read all store policies ↗
            </Link>
          </div>
        </div>
      </section>
    </Shell>
  );
}
