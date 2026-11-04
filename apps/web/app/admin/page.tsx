import Link from "next/link";
import { Dashboard } from "@/components/dashboard";
import { requireStaff, HttpError } from "@/lib/security";
import { redirect } from "next/navigation";
export const metadata = { title: "Business dashboard" };
export const dynamic = "force-dynamic";
export default async function Admin() {
  try {
    await requireStaff();
  } catch (error) {
    if (error instanceof HttpError && [401, 403].includes(error.status))
      redirect("/login");
    throw error;
  }
  return (
    <>
      <nav className="container">
        <Link href="/admin/security">Account security</Link>
      </nav>
      <Dashboard />
    </>
  );
}
