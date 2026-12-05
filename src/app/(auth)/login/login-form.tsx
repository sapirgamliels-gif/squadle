"use client";

import { useActionState } from "react";
import { signIn } from "../actions";
import { SubmitButton } from "@/components/submit-button";
import { FormMessage } from "@/components/form-message";

export function LoginForm({ next }: { next: string }) {
  const [state, action] = useActionState(signIn, undefined);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="next" value={next} />
      <label className="block">
        <span className="mb-1 block text-sm font-medium">אימייל</span>
        <input
          name="email"
          type="email"
          autoComplete="email"
          defaultValue={state?.values?.email}
          required
          className="field"
        />
      </label>
      <label className="block">
        <span className="mb-1 block text-sm font-medium">סיסמה</span>
        <input name="password" type="password" autoComplete="current-password" required className="field" />
      </label>
      <FormMessage error={state?.error} />
      <SubmitButton pendingText="מתחברים…">התחברות</SubmitButton>
    </form>
  );
}
