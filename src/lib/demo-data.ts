/**
 * The product tour's demo squad (DECISIONS "Product tour"): made-up friends, free time and plans,
 * built in the browser for the month on screen. Display only: never sent to the server, never saved,
 * never seen by anyone else. Every id is negative or starts with "demo-", so it can't match a real row.
 */
import type { GroupOption } from "@/components/audience-picker";
import { WEEKDAYS, ymd, type Ymd } from "@/lib/calendar";
import type { NotificationItem } from "@/lib/notifications";
import type { Availability, PlanDetail } from "@/lib/plans";
import type { Person } from "@/lib/types";
import type { CalendarPlan, CalendarSlot } from "@/app/(app)/homepage/types";

export type DemoData = {
  friends: Person[];
  groups: GroupOption[];
  slots: CalendarSlot[];
  plans: CalendarPlan[];
  undated: CalendarPlan[];
  /** "Friday drinks", as its plan sheet shows it */
  fridayDrinks: PlanDetail;
  notifications: NotificationItem[];
  /** A day where friends are free together (green), for the tour to point at */
  tourDay: Ymd;
};

const person = (key: string, first_name: string, last_name: string): Person => ({
  user_id: `demo-${key}`,
  first_name,
  last_name,
  avatar_url: null,
});
export const DEMO_FRIENDS = {
  maya: person("maya", "Maya", "Cohen"),
  noam: person("noam", "Noam", "Levi"),
  tal: person("tal", "Tal", "Mizrahi"),
  yoni: person("yoni", "Yoni", "Peretz"),
};

/** The days of the month on screen, the coming ones first (today included), then the past ones */
function demoDays(today: Ymd): Ymd[] {
  const [y, m] = [+today.slice(0, 4), +today.slice(5, 7)];
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const all = Array.from({ length: last }, (_, i) => ymd(y, m, i + 1));
  return [...all.filter((d) => d >= today), ...all.filter((d) => d < today).reverse()];
}

export function buildDemo(me: Person, today: Ymd): DemoData {
  const { maya, noam, tal, yoni } = DEMO_FRIENDS;
  const days = demoDays(today);
  const day = (i: number) => days[Math.min(i, days.length - 1)];

  let slotId = -1;
  const slot = (owner: Person, date: Ymd, start: string, end: string): CalendarSlot => ({
    slot_id: slotId--,
    owner_id: owner.user_id,
    slot_date: date,
    start_time: `${start}:00`,
    end_time: `${end}:00`,
    note: null,
    visibility: "all_friends",
    group_ids: [],
    friend_ids: [],
  });

  // Overlap days (2+ friends free at the same time): 3, 8 and 12. The tour points at day 3.
  const slots: CalendarSlot[] = [
    // My own free time, on 6 days
    slot(me, day(1), "18:00", "22:00"),
    slot(me, day(3), "17:00", "23:00"),
    slot(me, day(5), "10:00", "14:00"),
    slot(me, day(8), "19:00", "23:00"),
    slot(me, day(12), "18:00", "22:00"),
    slot(me, day(15), "09:00", "13:00"),
    // Friends, on 10 days
    slot(maya, day(0), "19:00", "22:00"),
    slot(maya, day(3), "18:00", "22:00"),
    slot(tal, day(3), "19:00", "23:00"),
    slot(noam, day(4), "12:00", "16:00"),
    slot(yoni, day(6), "20:00", "23:00"),
    slot(noam, day(8), "18:00", "23:00"),
    slot(yoni, day(8), "19:00", "22:00"),
    slot(maya, day(8), "20:00", "23:00"),
    slot(tal, day(10), "10:00", "13:00"),
    slot(tal, day(12), "17:00", "21:00"),
    slot(yoni, day(12), "18:00", "22:00"),
    slot(maya, day(14), "16:00", "20:00"),
    slot(noam, day(16), "11:00", "15:00"),
  ];

  const beachDay: CalendarPlan = {
    plan_id: -2,
    title: "Beach day",
    plan_date: day(9),
    start_time: "10:00:00",
    location: "Gordon Beach",
    status: "active",
    my_status: "confirmed",
    is_host: false,
  };
  const drinksLine: CalendarPlan = {
    plan_id: -1,
    title: "Friday drinks",
    plan_date: null,
    start_time: null,
    location: null,
    status: "active",
    my_status: "confirmed",
    is_host: true,
  };

  // Find a time: 2 of the 4 people in the plan marked when they're free (Fridays ahead, where possible)
  const fridays = days.filter((d) => d >= today && WEEKDAYS[new Date(`${d}T12:00:00Z`).getUTCDay()] === "Fri");
  const [f1, f2] = [fridays[0] ?? day(2), fridays[1] ?? day(7)];
  let availId = -1;
  const mark = (who: Person, date: Ymd, start: string, end: string): Availability => ({
    availability_id: availId--,
    user_id: who.user_id,
    avail_date: date,
    start_time: `${start}:00`,
    end_time: `${end}:00`,
  });

  const fridayDrinks: PlanDetail = {
    plan_id: -1,
    title: "Friday drinks",
    plan_date: null,
    start_time: null,
    location: null,
    visibility: "all_friends",
    status: "active",
    host: me,
    isHost: true,
    me: me.user_id,
    myStatus: "confirmed",
    myMessage: null,
    confirmed: [me, maya, tal],
    invited: [yoni],
    isMember: true,
    poll: "none",
    availability: [
      mark(maya, f1, "19:00", "23:00"),
      mark(maya, f2, "20:00", "23:00"),
      mark(tal, f1, "18:00", "22:00"),
    ],
    suggestions: [
      { suggestion_id: -1, location: "Rooftop bar", by: maya, voters: [] },
      { suggestion_id: -2, location: "Beer garden", by: tal, voters: [] },
    ],
    mySlots: [],
    pending: [{ participation_id: -1, person: noam, status: "requested", message: "Can I come too?" }],
    awaitingFriends: [],
    linkInvites: [],
    audience: { groupIds: [], friendIds: [] },
  };

  const notifications: NotificationItem[] = [
    {
      notification_id: -1,
      type: "join_request",
      created_at: new Date(Date.now() - 20 * 60000).toISOString(),
      read: false,
      actor: noam,
      plan: { plan_id: -1, title: "Friday drinks", status: "active", location: null, plan_date: null, start_time: null, place_poll: false, time_poll: false },
      plan_id: -1,
      friendship: null,
      my_plan_status: null,
    },
  ];

  return {
    friends: [maya, noam, tal, yoni],
    groups: [{ group_id: -1, name: "Close Friends", member_ids: [maya.user_id, tal.user_id, yoni.user_id] }],
    slots,
    plans: [beachDay],
    undated: [drinksLine],
    fridayDrinks,
    notifications,
    tourDay: day(3),
  };
}
