"use client";

import Link from "next/link";
import { useActionState } from "react";
import { updatePassword } from "../actions";
import { SubmitButton } from "@/components/submit-button";
import { FormMessage } from "@/components/form-message";

export function ResetPasswordForm() {
  const [state, action] = useActionState(updatePassword, undefined);
  if (state?.notice)
    return (
      <div className="space-y-4">
        <FormMessage notice={state.notice} />
        <Link href="/homepage" className="sq-btn sq-btn--primary">
          Let&apos;s go
        </Link>
      </div>
    );
  return (
    <form action={action} className="space-y-4">
      <label className="block">
        <span className="sq-label">New password</span>
        <input name="password" type="password" autoComplete="new-password" minLength={6} required className="sq-field" />
        <span className="sq-muted mt-1 block">At least 6 characters</span>
      </label>
      <label className="block">
        <span className="sq-label">Confirm new password</span>
        <input
          name="confirm_password"
          type="password"
          autoComplete="new-password"
          minLength={6}
          required
          className="sq-field"
        />
      </label>
      <FormMessage error={state?.error} />
      <SubmitButton pendingText="Saving…">Save password</SubmitButton>
    </form>
  );
}
