import Link from "next/link";
import { GoogleButton } from "@/components/google-button";
import { SignupForm } from "./signup-form";

export default async function SignupPage({ searchParams }: PageProps<"/signup">) {
  const params = await searchParams;
  const next = typeof params.next === "string" ? params.next : "/";
  const loginHref = next === "/" ? "/login" : `/login?next=${encodeURIComponent(next)}`;

  return (
    <div className="sq-card space-y-5 p-6">
      <h1 className="sq-section">Join the squad</h1>
      <SignupForm next={next} />
      <GoogleButton next={next} />
      <p className="text-center text-[15px]">
        Already in?{" "}
        <Link href={loginHref} className="font-bold text-blue hover:underline">
          Log in
        </Link>
      </p>
    </div>
  );
}
