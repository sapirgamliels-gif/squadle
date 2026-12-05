import { Avatar } from "@/components/avatar";
import { fullName } from "@/lib/format";
import type { FriendColor } from "@/lib/brand";

/** One person in a list: avatar, name, an optional line under it, and actions on the right */
export function PersonRow({
  person,
  detail,
  color,
  children,
  stacked = false,
}: {
  person: { user_id: string; first_name: string; last_name: string; avatar_url: string | null };
  detail?: React.ReactNode;
  color?: FriendColor;
  children?: React.ReactNode;
  /** Put the actions under the name, for rows with more than one button */
  stacked?: boolean;
}) {
  return (
    <li className={`flex gap-3 py-2.5 ${stacked ? "items-start" : "items-center"}`}>
      <Avatar user={person} size={44} color={color} />
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold">{fullName(person)}</p>
        {detail && <p className="sq-muted truncate">{detail}</p>}
        {stacked && children && <div className="mt-2">{children}</div>}
      </div>
      {!stacked && children && <div className="flex shrink-0 items-center gap-2">{children}</div>}
    </li>
  );
}
