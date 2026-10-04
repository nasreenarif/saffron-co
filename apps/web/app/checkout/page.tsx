import { Shell } from "@/components/shell";
import { Checkout } from "@/components/checkout";
export const metadata = { title: "Your checkout" };
export default function CheckoutPage() {
  return (
    <Shell>
      <div className="container page-section">
        <Checkout />
      </div>
    </Shell>
  );
}
