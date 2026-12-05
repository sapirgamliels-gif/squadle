import Link from "next/link";
import { ForgotPasswordForm } from "./forgot-password-form";

export default function ForgotPasswordPage() {
  return (
    <div className="sq-card space-y-5 p-6">
      <div>
        <h1 className="sq-section">Forgot your password?</h1>
        <p className="mt-1 text-muted">We&apos;ll email you a link to choose a new one.</p>
      </div>
      <ForgotPasswordForm />
      <p className="text-center text-[15px]">
        Remembered it?{" "}
        <Link href="/login" className="font-bold text-blue hover:underline">
          Log in
        </Link>
      </p>
    </div>
  );
}
