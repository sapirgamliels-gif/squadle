/**
 * The Squadle wordmark. Always on Navy: the file carries its own Navy background,
 * shown here as a rounded rectangle so it can sit on light screens.
 * Minimum width is 120px; below that, use <AppIcon />.
 */
export function Logo({ width = 200, className = "" }: { width?: number; className?: string }) {
  const w = Math.max(width, 120);
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/squadle-logo.svg"
      alt="Squadle"
      width={w}
      height={Math.round((w * 1412) / 3935)}
      className={`block rounded-[22px] ${className}`}
    />
  );
}

/** "Shared time": two overlapping calendars. For sizes where the wordmark is too small. */
export function AppIcon({ size = 40, className = "" }: { size?: number; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/squadle-app-icon.svg"
      alt="Squadle"
      width={size}
      height={size}
      className={`block rounded-[22%] ${className}`}
    />
  );
}
