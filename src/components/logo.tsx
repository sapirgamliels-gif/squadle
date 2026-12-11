/**
 * The Squadle logo, always on Navy (the files carry their own Navy background, shown here
 * as a rounded rectangle so they can sit on light screens). Minimum width 120px; below
 * that, use <AppIcon />.
 *  - "tagline" (main): wordmark + "Shared schedule with the squad."
 *  - "wordmark": name only, for places without room for the sentence
 */
const FILES = {
  tagline: { src: "/squadle-logo-tagline.svg", w: 4825, h: 2777 },
  wordmark: { src: "/squadle-logo.svg", w: 3935, h: 1412 },
} as const;

export function Logo({
  width = 200,
  variant = "tagline",
  className = "",
}: {
  width?: number;
  variant?: keyof typeof FILES;
  className?: string;
}) {
  const file = FILES[variant];
  const w = Math.max(width, 120);
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={file.src}
      alt={variant === "tagline" ? "Squadle. Shared schedule with the squad." : "Squadle"}
      width={w}
      height={Math.round((w * file.h) / file.w)}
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

/** The app header's logo: the colorful letters only (no navy pill, no tagline) */
export function HeaderLogo() {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src="/squadle-wordmark.svg" alt="Squadle" width={140} height={43} className="block h-auto w-[132px] md:w-[150px]" />
  );
}
