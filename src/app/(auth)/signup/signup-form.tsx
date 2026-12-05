"use client";

import { useActionState } from "react";
import { signUp } from "../actions";
import { SubmitButton } from "@/components/submit-button";
import { FormMessage } from "@/components/form-message";

export function SignupForm() {
  const [state, action] = useActionState(signUp, undefined);

  if (state?.notice) return <FormMessage notice={state.notice} />;

  return (
    <form action={action} className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <span className="mb-1 block text-sm font-medium">שם פרטי</span>
          <input name="first_name" defaultValue={state?.values?.first_name} autoComplete="given-name" required className="field" />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-medium">שם משפחה</span>
          <input name="last_name" defaultValue={state?.values?.last_name} autoComplete="family-name" className="field" />
        </label>
      </div>
      <label className="block">
        <span className="mb-1 block text-sm font-medium">אימייל</span>
        <input name="email" defaultValue={state?.values?.email} type="email" autoComplete="email" required className="field" />
      </label>
      <label className="block">
        <span className="mb-1 block text-sm font-medium">סיסמה</span>
        <input
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={6}
          required
          className="field"
        />
        <span className="mt-1 block text-xs text-muted">לפחות 6 תווים</span>
      </label>
      <label className="block">
        <span className="mb-1 block text-sm font-medium">
          טלפון <span className="font-normal text-muted">(לא חובה)</span>
        </span>
        <input name="phone" defaultValue={state?.values?.phone} type="tel" autoComplete="tel" className="field" />
      </label>
      <FormMessage error={state?.error} />
      <SubmitButton pendingText="נרשמים…">הרשמה</SubmitButton>
    </form>
  );
}
