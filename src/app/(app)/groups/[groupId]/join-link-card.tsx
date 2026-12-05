"use client";

import { useState, useTransition } from "react";
import { resetInviteLink } from "../actions";

/** F8: the group's join link, for admins to share on WhatsApp. Resetting it turns off the old one. */
export function JoinLinkCard({ groupId, initialToken }: { groupId: number; initialToken: string }) {
  const [token, setToken] = useState(initialToken);
  const [copied, setCopied] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const link = () => `${window.location.origin}/join/${token}`;

  async function copy() {
    await navigator.clipboard.writeText(link());
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <section className="sq-card sq-card--dark">
      <h2 className="sq-card-title">Join link</h2>
      <p className="mt-1 text-[15px] text-white/80">
        Anyone with this link can join the group, even if they aren&apos;t your friend yet.
      </p>
      <div className="mt-4 flex flex-col gap-2">
        <a
          className="sq-btn sq-btn--primary"
          href="#"
          onClick={(e) => {
            e.preventDefault();
            const text = `Join our group on Squadle, so we can stop the WhatsApp back-and-forth 🙌 ${link()}`;
            window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener");
          }}
        >
          Share on WhatsApp
        </a>
        <button type="button" onClick={copy} className="sq-btn sq-btn--secondary">
          {copied ? "Copied!" : "Copy link"}
        </button>
        {confirmReset ? (
          <div className="mt-1 space-y-2 text-center">
            <p className="text-[15px] text-white/80">The old link will stop working.</p>
            <div className="flex justify-center gap-4">
              <button
                type="button"
                className="cursor-pointer font-bold text-white hover:underline"
                disabled={pending}
                onClick={() =>
                  start(async () => {
                    const res = await resetInviteLink(groupId);
                    if (res.ok && res.token) {
                      setToken(res.token);
                      setNotice("New link ready. The old one no longer works.");
                    } else if (!res.ok) setNotice(res.error);
                    setConfirmReset(false);
                  })
                }
              >
                {pending ? "…" : "Make a new link"}
              </button>
              <button
                type="button"
                className="cursor-pointer text-white/80 hover:underline"
                onClick={() => setConfirmReset(false)}
              >
                Keep this one
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            className="mt-1 cursor-pointer text-[15px] text-white/80 hover:underline"
            onClick={() => {
              setConfirmReset(true);
              setNotice(null);
            }}
          >
            Reset link
          </button>
        )}
        {notice && <p className="text-center text-[15px] text-white">{notice}</p>}
      </div>
    </section>
  );
}
