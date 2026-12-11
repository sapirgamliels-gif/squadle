/** A page's title; "aside" is a small, quiet label on the same line */
export function PageHeader({ title, aside }: { title: string; aside?: string }) {
  return (
    <header className="mb-6 flex flex-wrap items-baseline gap-x-3 gap-y-1">
      <h1 className="sq-title">{title}</h1>
      {aside && <span className="text-[13px] font-semibold text-muted">{aside}</span>}
    </header>
  );
}
