import Link from "next/link";
import { GoogleButton } from "@/components/google-button";
import { SignupForm } from "./signup-form";

export default function SignupPage() {
  return (
    <div className="card space-y-5 p-6">
      <h2 className="text-xl font-bold">הרשמה</h2>
      <SignupForm />
      <GoogleButton />
      <p className="text-center text-sm text-muted">
        כבר יש לך חשבון?{" "}
        <Link href="/login" className="font-semibold text-brand hover:underline">
          להתחברות
        </Link>
      </p>
    </div>
  );
}
