"use client";

import { useState, useTransition } from "react";
import { createInvite } from "@/app/(app)/invite-actions";

const MESSAGE = "Join me on Squadle so we can see when we're free and make plans:";

/**
 * DECISIONS "Invite someone who isn't on Squadle yet": makes my personal join link and opens
 * the phone's share sheet (WhatsApp, SMS…). Squadle itself never sends anything.
 * Where sharing isn't available, the link can be copied or sent on WhatsApp.
 */
export function InviteToSquadle({
  phone,
  planId,
  onInvited,
}: {
  phone: string;
  planId?: number;
  /** After the link is made (e.g. so a new plan also invites them) */
  onInvited?: (phone: string) => void;
}) {
  const [pending, start] = useTransition();
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<"idle" | "shared" | "fallback">("idle");
  const [copied, setCopied] = useState(false);

  const share = async (link: string) => {
    if (!navigator.share) return setStatus("fallback");
    try {
      await navigator.share({ title: "Join me on Squadle", text: MESSAGE, url: link });
      setStatus("shared");
    } catch (e) {
      // Closing the share sheet isn't an error; anything else (e.g. no permission) → other ways to send
      setStatus((e as Error).name === "AbortError" ? "idle" : "fallback");
    }
  };

  if (url && status === "fallback")
    return (
      <div className="space-y-2 rounded-2xl bg-white p-3">
        <p className="font-semibold">Send them this link:</p>
        <input readOnly value={url} onFocus={(e) => e.target.select()} className="sq-field !text-[14px]" aria-label="Invite link" />
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="sq-btn sq-btn--sm sq-btn--secondary"
            onClick={async () => {
              await navigator.clipboard?.writeText(url).catch(() => {});
              setCopied(true);
            }}
          >
            {copied ? "Copied!" : "Copy link"}
          </button>
          <a
            className="sq-btn sq-btn--sm sq-btn--confirm"
            href={`https://wa.me/?text=${encodeURIComponent(`${MESSAGE} ${url}`)}`}
            target="_blank"
            rel="noreferrer"
          >
            WhatsApp
          </a>
        </div>
      </div>
    );

  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          className="sq-btn sq-btn--sm sq-btn--primary"
          disabled={pending}
          aria-busy={pending}
          onClick={() => {
            setError(null);
            // Already made: share straight from the tap (some phones only allow sharing right after a tap)
            if (url) return void share(url);
            start(async () => {
              const res = await createInvite(phone, planId);
              if (!res.ok) return setError(res.error);
              const link = `${window.location.origin}/i/${res.token}`;
              setUrl(link);
              onInvited?.(phone);
              await share(link);
            });
          }}
        >
          {pending ? "…" : url ? "Share the link again" : "Invite to Squadle"}
        </button>
        {status === "shared" && <span className="sq-muted font-semibold">Invite sent ✓</span>}
      </div>
      {error && <p className="sq-muted">{error}</p>}
    </div>
  );
}
