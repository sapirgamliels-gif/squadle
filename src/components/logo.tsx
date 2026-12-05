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

/**
 * The app header's logo: the colorful letters (no navy pill) with the tagline
 * set underneath in the logo font (Bagel Fat One), mixing small and large
 * words as in squadle-logo-tagline.svg. The tagline runs a little wider than the letters.
 */
export function HeaderLogo() {
  return (
    <span className="flex flex-col items-start">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/squadle-wordmark.svg" alt="" width={140} height={43} className="block h-auto w-[140px] md:w-[160px]" />
      <span className="mt-1.5 whitespace-nowrap font-display leading-none text-white md:mt-2" aria-hidden="true">
        <span className="text-[11px] md:text-[12.5px]">Shared </span>
        <span className="text-[14px] md:text-[16px]">schedule</span>
        <span className="text-[11px] md:text-[12.5px]"> with the </span>
        <span className="text-[14px] md:text-[16px]">squad.</span>
      </span>
      <span className="sr-only">Squadle. Shared schedule with the squad.</span>
    </span>
  );
}
