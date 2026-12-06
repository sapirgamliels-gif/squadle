"use client";

import { useEffect, useId } from "react";

/** A small sheet that slides up from the bottom, over everything (confirmations, details) */
export function BottomSheet({
  title,
  subtitle,
  onClose,
  children,
}: {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const id = useId();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center" role="dialog" aria-modal="true" aria-labelledby={id}>
      <button type="button" aria-label="Close" className="absolute inset-0 bg-navy/40" onClick={onClose} />
      <div className="sq-sheet relative w-full max-w-md space-y-3 rounded-t-3xl bg-white p-5 pb-8 shadow-2xl">
        <span className="mx-auto block h-1.5 w-10 rounded-full bg-sky" aria-hidden="true" />
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p id={id} className="text-[19px] font-extrabold break-words">
              {title}
            </p>
            {subtitle && <p className="sq-muted">{subtitle}</p>}
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="flex size-9 shrink-0 items-center justify-center rounded-full bg-sky font-bold"
          >
            ×
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
