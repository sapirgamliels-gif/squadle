"use client";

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
        <span className="sq-label">Email</span>
        <input
          name="email"
          type="email"
          autoComplete="email"
          defaultValue={state?.values?.email}
          required
          className="sq-field"
        />
      </label>
      <label className="block">
        <span className="sq-label">Password</span>
        <input name="password" type="password" autoComplete="current-password" required className="sq-field" />
      </label>
      <FormMessage error={state?.error} />
      <SubmitButton pendingText="Logging in…">Log in</SubmitButton>
    </form>
  );
}
