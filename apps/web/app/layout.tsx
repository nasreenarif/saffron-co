import { launchConfigured } from "@/lib/config";
import type { Metadata } from "next";
import "./globals.css";
import { ShopProvider } from "@/components/shop-context";
export const metadata: Metadata = {
  title: {
    default: "Saffron Co. — A little care, every day.",
    template: "%s | Saffron Co.",
  },
  description:
    "Discover Saffron Co. Face washes and serums for your everyday ritual.",
  robots: {
    index: launchConfigured(),
    follow: launchConfigured(),
  },
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>
        <ShopProvider>{children}</ShopProvider>
      </body>
    </html>
  );
}
