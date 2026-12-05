import Link from "next/link";
import { FormMessage } from "@/components/form-message";
import { LoginForm } from "./login-form";

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const params = await searchParams;
  const next = typeof params.next === "string" ? params.next : "/homepage";
  const authError = params.error === "auth" ? "That link didn't work or has expired. Log in again" : undefined;

  return (
    <div className="sq-card space-y-5 p-6">
      <h1 className="sq-section">Welcome back</h1>
      <FormMessage error={authError} />
      <LoginForm next={next} />
      <p className="text-center text-[15px]">
        New here?{" "}
        <Link
          href={next === "/homepage" ? "/register" : `/register?next=${encodeURIComponent(next)}`}
          className="font-bold text-blue hover:underline"
        >
          Join the squad
        </Link>
      </p>
    </div>
  );
}
