"use client";

import Link from "next/link";
import { useActionState } from "react";
import { signIn } from "../actions";
import { SubmitButton } from "@/components/submit-button";
import { FormMessage } from "@/components/form-message";

export function LoginForm({ next }: { next: string }) {
  const [state, action] = useActionState(signIn, undefined);
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="next" value={next} />
      <label className="block">
        <span className="sq-label">Phone or email</span>
        <input
          name="login"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          defaultValue={state?.values?.login}
          required
          className="sq-field"
        />
      </label>
      <label className="block">
        <span className="sq-label">Password</span>
        <input name="password" type="password" autoComplete="current-password" required className="sq-field" />
        <Link href="/forgot-password" className="mt-1.5 inline-block text-[15px] font-semibold text-blue hover:underline">
          Forgot password?
        </Link>
      </label>
      <FormMessage error={state?.error} />
      <SubmitButton pendingText="Logging in…">Log in</SubmitButton>
    </form>
  );
}
