export function FormMessage({ error, notice }: { error?: string; notice?: string }) {
  if (error)
    return (
      <p role="alert" className="rounded-2xl bg-[#FFE4EC] px-4 py-3 text-[15px] font-semibold text-navy">
        {error}
      </p>
    );
  if (notice)
    return (
      <p role="status" className="rounded-2xl bg-[#D7F5EA] px-4 py-3 text-[15px] font-semibold text-navy">
        {notice}
      </p>
    );
  return null;
}
