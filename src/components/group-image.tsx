/** A group's photo, or a rounded square with its first letter in brand purple */
export function GroupImage({
  group,
  size = 48,
}: {
  group: { name: string; image_url: string | null };
  size?: number;
}) {
  const style = { width: size, height: size, borderRadius: size * 0.3 };
  if (group.image_url) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={group.image_url} alt="" width={size} height={size} className="shrink-0 object-cover" style={style} />
    );
  }
  return (
    <span
      aria-hidden="true"
      className="inline-flex shrink-0 items-center justify-center bg-violet font-bold text-white"
      style={{ ...style, fontSize: size * 0.42 }}
    >
      {(group.name.trim()[0] ?? "?").toUpperCase()}
    </span>
  );
}
