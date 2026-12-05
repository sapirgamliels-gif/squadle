"use client";

import { useActionState } from "react";
import { register } from "../actions";
import { SubmitButton } from "@/components/submit-button";
import { FormMessage } from "@/components/form-message";

export function RegisterForm({ next = "/homepage", invite }: { next?: string; invite?: string }) {
  const [state, action] = useActionState(register, undefined);

  if (state?.notice) return <FormMessage notice={state.notice} />;

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="next" value={next} />
      {invite && <input type="hidden" name="invite" value={invite} />}
      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <span className="sq-label">First name</span>
          <input
            name="first_name"
            defaultValue={state?.values?.first_name}
            autoComplete="given-name"
            required
            className="sq-field"
          />
        </label>
        <label className="block">
          <span className="sq-label">Last name</span>
          <input
            name="last_name"
            defaultValue={state?.values?.last_name}
            autoComplete="family-name"
            required
            className="sq-field"
          />
        </label>
      </div>
      <label className="block">
        <span className="sq-label">Email</span>
        <input
          name="email"
          type="email"
          defaultValue={state?.values?.email}
          autoComplete="email"
          required
          className="sq-field"
        />
      </label>
      <label className="block">
        <span className="sq-label">Phone</span>
        <input
          name="phone"
          type="tel"
          inputMode="tel"
          placeholder="050-123-4567"
          defaultValue={state?.values?.phone}
          autoComplete="tel"
          required
          className="sq-field"
        />
        <span className="sq-muted mt-1 block">Friends find you by this number</span>
      </label>
      <label className="block">
        <span className="sq-label">Password</span>
        <input name="password" type="password" autoComplete="new-password" minLength={6} required className="sq-field" />
        <span className="sq-muted mt-1 block">At least 6 characters</span>
      </label>
      <label className="block">
        <span className="sq-label">Confirm password</span>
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
      <SubmitButton pendingText="Creating your account…">Create account</SubmitButton>
    </form>
  );
}
