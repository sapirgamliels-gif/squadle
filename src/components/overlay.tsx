"use client";

import { useEffect, useRef } from "react";

/**
 * A panel over the current page (DECISIONS: plans and days open as overlays):
 * a bottom sheet on mobile, a centered modal with a dimmed page behind it on desktop.
 * Closes with Escape, the close button, or a tap on the dimmed page.
 */
export function Overlay({
  title,
  onClose,
  children,
}: {
  title: React.ReactNode;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    panel.current?.focus();
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center md:items-center md:p-6">
      <button type="button" aria-label="Close" className="absolute inset-0 bg-navy/45" onClick={onClose} />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={typeof title === "string" ? title : undefined}
        tabIndex={-1}
        className="relative flex max-h-[88dvh] w-full flex-col rounded-t-[28px] bg-sky pb-[env(safe-area-inset-bottom)] shadow-2xl outline-none md:max-h-[85dvh] md:max-w-lg md:rounded-[28px]"
      >
        <div className="mx-auto mt-2.5 h-1.5 w-10 rounded-full bg-navy/20 md:hidden" aria-hidden="true" />
        <div className="flex items-center justify-between gap-3 px-5 pb-2 pt-3">
          <h2 className="sq-section min-w-0">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex size-9 shrink-0 items-center justify-center rounded-full bg-white text-xl leading-none font-bold"
          >
            ×
          </button>
        </div>
        <div className="overflow-y-auto px-5 pb-6">{children}</div>
      </div>
    </div>
  );
}
