"use server";

import { requireUser } from "@/lib/auth";
import { getNotification, type NotificationItem } from "@/lib/notifications";

/** Mark all my notifications as read (when I open the panel) */
export async function markAllRead(): Promise<void> {
  const { supabase } = await requireUser();
  await supabase.from("notifications").update({ read_at: new Date().toISOString() }).is("read_at", null);
}

/** How many unread notifications I have (checked now and then to keep the bell fresh) */
export async function unreadCount(): Promise<number> {
  const { supabase } = await requireUser();
  const { count } = await supabase
    .from("notifications")
    .select("notification_id", { count: "exact", head: true })
    .is("read_at", null);
  return count ?? 0;
}

/** A notification that just arrived (Realtime sends only its id), for the toast */
export async function notificationItem(id: number): Promise<NotificationItem | null> {
  const { supabase, user } = await requireUser();
  return getNotification(supabase, user.id, id);
}
