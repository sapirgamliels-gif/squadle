import type { Ymd } from "@/lib/calendar";
import type { ParticipationStatus, PlanStatus, Visibility } from "@/lib/types";

export type CalendarSlot = {
  slot_id: number;
  owner_id: string;
  slot_date: Ymd;
  start_time: string;
  end_time: string;
  note: string | null;
  visibility: Visibility;
  /** Only filled for my own slots (the audience is seen only by the owner) */
  group_ids: number[];
  friend_ids: string[];
};

export type CalendarPlan = {
  plan_id: number;
  title: string;
  plan_date: Ymd | null;
  start_time: string | null;
  location: string | null;
  status: PlanStatus;
  /** null: a plan I can see (by its visibility) but am not part of */
  my_status: ParticipationStatus | null;
  is_host: boolean;
};
