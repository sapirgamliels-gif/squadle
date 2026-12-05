"use client";

import { useFormStatus } from "react-dom";

export function SubmitButton({
  children,
  pendingText = "One sec…",
  variant = "primary",
}: {
  children: React.ReactNode;
  pendingText?: string;
  variant?: "primary" | "secondary" | "ghost";
}) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={`sq-btn sq-btn--${variant}`} disabled={pending} aria-busy={pending}>
      {pending ? pendingText : children}
    </button>
  );
}
