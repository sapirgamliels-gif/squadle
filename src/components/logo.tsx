/** לוגו: שלוש בועות חופפות — "מתי כולנו פנויים" */
export function Logo({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      <rect width="48" height="48" rx="14" fill="var(--brand)" />
      <circle cx="18" cy="20" r="8" fill="#fff" opacity="0.9" />
      <circle cx="30" cy="20" r="8" fill="#fff" opacity="0.7" />
      <circle cx="24" cy="30" r="8" fill="#fff" opacity="0.55" />
    </svg>
  );
}
