import { redirect } from "next/navigation";
import { SignupWizard } from "@/features/auth/components/SignupWizard";

// Public registration is closed: the merit application at /batch is the only way in.
// Set NEXT_PUBLIC_REGISTRATION_OPEN=1 at build time to reopen public sign-up.
const REGISTRATION_OPEN = process.env.NEXT_PUBLIC_REGISTRATION_OPEN === "1";

export const metadata = { title: "Apply" };

export default function SignupPage() {
  if (!REGISTRATION_OPEN) redirect("/batch");
  return <SignupWizard />;
}
