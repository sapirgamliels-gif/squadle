"use client";

import { useActionState } from "react";
import { requestPasswordReset } from "../actions";
import { SubmitButton } from "@/components/submit-button";
import { FormMessage } from "@/components/form-message";

export function ForgotPasswordForm() {
  const [state, action] = useActionState(requestPasswordReset, undefined);
  if (state?.notice) return <FormMessage notice={state.notice} />;
  return (
    <form action={action} className="space-y-4">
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
      <FormMessage error={state?.error} />
      <SubmitButton pendingText="Sending…">Send me a link</SubmitButton>
    </form>
  );
}
