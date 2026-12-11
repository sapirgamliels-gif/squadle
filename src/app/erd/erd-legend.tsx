"use client";

// The legend, in Hebrew and collapsible: each Chen shape on the page and what it means

import { useState } from "react";

const NAVY = "#1D2B53";

const ITEMS: { label: string; note?: string; shape: React.ReactNode }[] = [
  { label: "ישות", note: "מלבן", shape: <rect x="4" y="9" width="40" height="18" rx="3" fill={NAVY} /> },
  {
    label: "ישות פירוט",
    note: "מלבן בהיר: מחליפה קשר M:N",
    shape: <rect x="4" y="9" width="40" height="18" rx="3" fill="#EEEAFF" stroke="#7B5CFF" strokeWidth="2" />,
  },
  { label: "קשר", note: "מעוין, שם הקשר בתוכו", shape: <path d="M4 18 L24 6 L44 18 L24 30 Z" fill="#F7457A" /> },
  { label: "תכונה", note: "אליפסה", shape: <ellipse cx="24" cy="18" rx="20" ry="10" fill="#fff" stroke="#12B886" strokeWidth="2" /> },
  {
    label: "מפתח ראשי",
    note: "קו תחתון",
    shape: (
      <>
        <ellipse cx="24" cy="18" rx="20" ry="10" fill="#fff" stroke="#FF8A1F" strokeWidth="2" />
        <text x="24" y="22" textAnchor="middle" fontSize="11" fontWeight="700" fill={NAVY} textDecoration="underline">
          id
        </text>
      </>
    ),
  },
  {
    label: "תכונה נגזרת",
    note: "מחושבת, לא נשמרת",
    shape: <ellipse cx="24" cy="18" rx="20" ry="10" fill="#fff" stroke="#12B886" strokeWidth="2" strokeDasharray="4 3" />,
  },
  {
    label: "תכונה מורכבת",
    note: "מתפצלת לתת-תכונות",
    shape: (
      <>
        <path d="M24 22 L10 7 M24 22 L38 7" stroke="#12B886" strokeWidth="1.5" />
        <ellipse cx="24" cy="25" rx="14" ry="7" fill="#fff" stroke="#12B886" strokeWidth="2" />
        <ellipse cx="9" cy="7" rx="7" ry="4" fill="#fff" stroke="#2F6BFF" strokeWidth="1.5" />
        <ellipse cx="39" cy="7" rx="7" ry="4" fill="#fff" stroke="#2F6BFF" strokeWidth="1.5" />
      </>
    ),
  },
  {
    label: "ישות חלשה",
    note: "מלבן כפול (אין במודל)",
    shape: (
      <>
        <rect x="3" y="8" width="42" height="20" fill="#fff" stroke={NAVY} strokeWidth="2" />
        <rect x="7" y="12" width="34" height="12" fill="none" stroke={NAVY} strokeWidth="1.5" />
      </>
    ),
  },
  {
    label: "קשר מזהה",
    note: "מעוין כפול (אין במודל)",
    shape: (
      <>
        <path d="M3 18 L24 5 L45 18 L24 31 Z" fill="#fff" stroke="#F7457A" strokeWidth="2" />
        <path d="M10 18 L24 10 L38 18 L24 26 Z" fill="none" stroke="#F7457A" strokeWidth="1.5" />
      </>
    ),
  },
  {
    label: "(min,max)",
    note: "ליד ישות X: כמה מופעים של X מתקשרים למופע אחד של הישות שבצד השני",
    shape: (
      <>
        <rect x="2" y="8" width="44" height="20" rx="10" fill="#7B5CFF" />
        <text x="24" y="22" textAnchor="middle" fontSize="11" fontWeight="700" fill="#fff">
          (0,N)
        </text>
      </>
    ),
  },
];

export function ErdLegend() {
  const [open, setOpen] = useState(false);
  return (
    <section dir="rtl" lang="he" aria-label="מקרא" className="erd-panel erd-legend">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open}>
        מקרא {open ? "▾" : "◂"}
      </button>
      {open && (
        <ul className="mt-2 space-y-1">
          {ITEMS.map((it) => (
            <li key={it.label} className="flex items-center gap-2">
              <svg width="40" height="30" viewBox="0 0 48 36" aria-hidden="true" className="shrink-0" style={{ direction: "ltr" }}>
                {it.shape}
              </svg>
              <span className="leading-tight">
                <bdi className="font-bold">{it.label}</bdi>
                {it.note && <span className="block text-muted">{it.note}</span>}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
