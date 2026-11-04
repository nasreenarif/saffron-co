import Link from "next/link";
import { redirect } from "next/navigation";
import { requireStaff, HttpError } from "@/lib/security";
import { AccountSecurity } from "@/components/account-security";
export const dynamic = "force-dynamic";
export default async function StaffSecurity() {
  try {
    await requireStaff();
  } catch (e) {
    if (e instanceof HttpError && [401, 403].includes(e.status))
      redirect("/login");
    throw e;
  }
  return (
    <main className="container page-section account-box">
      <Link href="/admin">Back to dashboard</Link>
      <AccountSecurity scope="staff" />
    </main>
  );
}
