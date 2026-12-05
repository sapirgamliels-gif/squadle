/** מסך שעוד לא נבנה — מציין באיזה שלב בסדר הבנייה (סעיף 8) הוא מגיע */
export function ComingSoon({ stage, features, text }: { stage: number; features: string; text: string }) {
  return (
    <div className="card flex flex-col items-center gap-2 py-10 text-center">
      <span className="rounded-full bg-brand-soft px-3 py-1 text-xs font-semibold text-brand-strong">
        שלב {stage} · {features}
      </span>
      <p className="max-w-xs text-muted">{text}</p>
    </div>
  );
}
