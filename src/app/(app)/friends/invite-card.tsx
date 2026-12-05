"use client";

import { useState } from "react";

/** F6: a personal invite link to share on WhatsApp. Whoever opens it can add you right away. */
export function InviteCard({ userId, firstName }: { userId: string; firstName: string }) {
  const [copied, setCopied] = useState(false);

  const link = () => `${window.location.origin}/invite/${userId}`;
  const message = () => `${firstName} wants you on Squadle, so we can stop the WhatsApp back-and-forth 🙌 ${link()}`;

  async function copy() {
    await navigator.clipboard.writeText(link());
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="sq-card sq-card--dark">
      <h2 className="sq-card-title">Bring your squad</h2>
      <p className="mt-1 text-[15px] text-white/80">Not on Squadle yet? Send them your link.</p>
      <div className="mt-4 flex flex-col gap-2">
        <a
          className="sq-btn sq-btn--primary"
          href="#"
          onClick={(e) => {
            e.preventDefault();
            window.open(`https://wa.me/?text=${encodeURIComponent(message())}`, "_blank", "noopener");
          }}
        >
          Invite on WhatsApp
        </a>
        <button type="button" onClick={copy} className="sq-btn sq-btn--secondary">
          {copied ? "Copied!" : "Copy link"}
        </button>
      </div>
    </div>
  );
}
