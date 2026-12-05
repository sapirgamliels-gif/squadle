import Link from "next/link";
import { GoogleButton } from "@/components/google-button";
import { SignupForm } from "./signup-form";

export default function SignupPage() {
  return (
    <div className="sq-card space-y-5 p-6">
      <h1 className="sq-section">Join the squad</h1>
      <SignupForm />
      <GoogleButton />
      <p className="text-center text-[15px]">
        Already in?{" "}
        <Link href="/login" className="font-bold text-blue hover:underline">
          Log in
        </Link>
      </p>
    </div>
  );
}
