import Link from "next/link";
import { RegisterForm } from "./register-form";

export default async function RegisterPage({ searchParams }: PageProps<"/register">) {
  const params = await searchParams;
  const next = typeof params.next === "string" ? params.next : "/homepage";
  const loginHref = next === "/homepage" ? "/login" : `/login?next=${encodeURIComponent(next)}`;

  return (
    <div className="sq-card space-y-5 p-6">
      <h1 className="sq-section">Join the squad</h1>
      <RegisterForm next={next} />
      <p className="text-center text-[15px]">
        Already in?{" "}
        <Link href={loginHref} className="font-bold text-blue hover:underline">
          Log in
        </Link>
      </p>
    </div>
  );
}
