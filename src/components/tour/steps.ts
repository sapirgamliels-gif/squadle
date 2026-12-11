/** The product tour's steps (DECISIONS "Product tour"). Targets are data-tour="…" attributes in the app. */
export type TourStep = {
  id: string;
  /** The element to spotlight; none: a card in the middle of the screen */
  target?: string;
  title: string;
  text: string;
  /** The page the step is on: the tour goes there first */
  path?: "/homepage" | "/profile";
  /** The demo plan "Friday drinks" is open for this step */
  sheet?: boolean;
  /** Where the card prefers to go (default: under the element) */
  placement?: "above";
  /** The opening and closing cards have their own buttons */
  kind?: "welcome" | "finish";
};

const at = (name: string) => `[data-tour="${name}"]`;

/** Shown to first-time users on demo data: the calendar, a plan, then the profile */
export const MAIN_TOUR: TourStep[] = [
  { id: "welcome", kind: "welcome", path: "/homepage", title: "Welcome to Squadle!", text: "Let's take a quick tour." },
  {
    id: "calendar",
    target: at("calendar"),
    path: "/homepage",
    title: "Your squad's calendar",
    text: "This is your squad's calendar. The dots show who's free.",
  },
  {
    id: "free-day",
    target: at("free-day"),
    path: "/homepage",
    title: "Mark your free time",
    text: "Tap any day to mark when you're free.",
  },
  {
    id: "overlap",
    target: at("overlap"),
    path: "/homepage",
    // Above, so the green days under the dropdown stay in view
    placement: "above",
    title: "Free together",
    text: "Pick friends and see when you're all free together.",
  },
  { id: "make-plan", target: at("make-plan"), path: "/homepage", title: "Make a plan", text: "Start a plan, no date needed yet." },
  {
    id: "find-a-time",
    target: at("find-a-time"),
    path: "/homepage",
    sheet: true,
    title: "Find a time",
    text: "Everyone marks when they're free, and you see the best time.",
  },
  {
    id: "place",
    target: at("place"),
    path: "/homepage",
    sheet: true,
    title: "Where should we go?",
    text: "Suggest places and let the squad vote.",
  },
  {
    id: "invite",
    target: at("invite-friends"),
    path: "/homepage",
    sheet: true,
    title: "Invite friends",
    text: "Invite friends to this plan.",
  },
  {
    id: "copy-link",
    target: at("copy-link"),
    path: "/homepage",
    sheet: true,
    title: "Share the plan",
    text: "Or share the link on WhatsApp.",
  },
  { id: "memories", target: at("memories"), path: "/homepage", title: "Memories", text: "Albums from your past plans live here." },
  { id: "bell", target: at("bell"), path: "/homepage", title: "Notifications", text: "Requests and updates land here." },
  { id: "avatar", target: at("avatar"), path: "/homepage", title: "Your profile", text: "Next: build your squad." },
  {
    id: "friend-phone",
    target: at("friend-phone"),
    path: "/profile",
    title: "Add friends",
    text: "Add friends by their phone number.",
  },
  {
    id: "new-squad",
    target: at("new-squad"),
    path: "/profile",
    title: "Who's your squad?",
    text: "Choose who can see your free time. You can set a different squad for different times.",
  },
  {
    id: "finish",
    kind: "finish",
    path: "/profile",
    title: "You're all set!",
    text: "Your calendar is waiting. Mark when you're free and make your first plan.",
  },
];

/** For people who joined through a plan link: the real plan they were invited to, no demo data */
export const PLAN_TOUR: TourStep[] = [
  {
    id: "find-a-time",
    target: at("find-a-time"),
    title: "Find a time",
    text: "Everyone marks when they're free, and you see the best time.",
  },
  { id: "place", target: at("place"), title: "Where should we go?", text: "Suggest places and let the squad vote." },
  { id: "copy-link", target: at("copy-link"), title: "Share the plan", text: "Or share the link on WhatsApp." },
];
