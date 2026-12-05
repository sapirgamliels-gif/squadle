import { colorForId, type FriendColor } from "@/lib/brand";

/** Friend avatar: a photo, or a circle in the friend's color with the first letter of their name */
export function Avatar({
  user,
  size = 40,
  color,
}: {
  user: { user_id: string; first_name: string; avatar_url: string | null };
  size?: number;
  color?: FriendColor;
}) {
  if (user.avatar_url) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={user.avatar_url}
        alt=""
        width={size}
        height={size}
        className="shrink-0 rounded-full object-cover"
        style={{ width: size, height: size }}
      />
    );
  }
  const c = color ?? colorForId(user.user_id);
  return (
    <span
      aria-hidden="true"
      className="inline-flex shrink-0 items-center justify-center rounded-full font-bold"
      style={{ width: size, height: size, fontSize: size * 0.42, background: c.bg, color: c.text }}
    >
      {(user.first_name.trim()[0] ?? "?").toUpperCase()}
    </span>
  );
}
