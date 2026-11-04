import { Shell } from "@/components/shell";
import { EmailVerification } from "@/components/email-verification";
export default function RecoverAccount() {
  return (
    <Shell>
      <main className="container page-section account-box">
        <EmailVerification recovery />
      </main>
    </Shell>
  );
}
