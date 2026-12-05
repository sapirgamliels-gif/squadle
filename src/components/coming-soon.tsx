/** A screen that isn't built yet: shows which build stage (spec section 8) brings it */
export function ComingSoon({ stage, features, text }: { stage: number; features: string; text: string }) {
  return (
    <div className="sq-card flex flex-col items-center gap-3 py-8 text-center">
      <span className="sq-tag sq-tag--soft">
        Stage {stage} · {features}
      </span>
      <p className="max-w-xs text-muted">{text}</p>
    </div>
  );
}
