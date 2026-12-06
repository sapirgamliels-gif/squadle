"use client";

import { useCallback, useRef } from "react";

/**
 * Shows which button started an action (a spinner, via aria-busy in globals.css),
 * without wiring a "busy" flag into every button.
 *   const busy = useBusy();
 *   <div onClickCapture={busy.capture} onSubmitCapture={busy.capture}>…</div>
 *   const done = busy.begin(); await action(); done();
 * The button is the one just clicked, or the form's submit button.
 */
export function useBusy() {
  const last = useRef<HTMLElement | null>(null);

  const capture = useCallback((e: React.SyntheticEvent) => {
    const native = e.nativeEvent as SubmitEvent;
    const el = (native.submitter as HTMLElement | null) ?? (e.target as HTMLElement).closest?.("button");
    // Clicks outside a button (e.g. dragging on Find a time) forget the last button
    last.current = el ?? null;
  }, []);

  const begin = useCallback(() => {
    const el = last.current;
    last.current = null;
    if (!el || el.getAttribute("aria-busy") === "true") return () => {};
    el.setAttribute("aria-busy", "true");
    return () => el.removeAttribute("aria-busy");
  }, []);

  return { capture, begin };
}
