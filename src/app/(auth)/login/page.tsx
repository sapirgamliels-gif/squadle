import Link from "next/link";
import { GoogleButton } from "@/components/google-button";
import { FormMessage } from "@/components/form-message";
import { LoginForm } from "./login-form";

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const params = await searchParams;
  const next = typeof params.next === "string" ? params.next : "/";
  const authError = params.error === "auth" ? "קישור ההתחברות לא תקין או שפג תוקפו" : undefined;

  return (
    <div className="card space-y-5 p-6">
      <h2 className="text-xl font-bold">התחברות</h2>
      <FormMessage error={authError} />
      <LoginForm next={next} />
      <Divider />
      <GoogleButton next={next} />
      <p className="text-center text-sm text-muted">
        עוד אין לך חשבון?{" "}
        <Link href="/signup" className="font-semibold text-brand hover:underline">
          להרשמה
        </Link>
      </p>
    </div>
  );
}

function Divider() {
  return (
    <div className="flex items-center gap-3 text-xs text-muted">
      <span className="h-px flex-1 bg-border" />
      או
      <span className="h-px flex-1 bg-border" />
    </div>
  );
}
