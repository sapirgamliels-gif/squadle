# Squadle – Decisions

These decisions override SPEC.md wherever the two differ.

## Which documents to use
- The spec is SPEC.md (English, "Product Requirements & Feature Specification").
- Ignore the old Hebrew spec ("מסמך אפיון – אפליקציה לתיאום מפגשים בין חברים", with ERD/DSD tabs). It is outdated.
  There are no group pages and no group coordination rounds ("תיאום") in this app.

## Homepage
- The homepage (/homepage) is the calendar. Month view, navigate between months, day cells show plans, my free time and friends' visible free time.

## General
- App name: Squadle.
- All UI text is in English, left-to-right.
- Mobile-first web app.
- The main create button says "Make a plan" / "New plan" (not "Activity").

## Authentication
(Replaces the earlier "phone number + password only" decision.)
- Register with: first name, last name, email, phone number, password. Email and phone are both unique.
- Log in with phone number OR email, plus password.
- Password recovery by email (standard Supabase email auth). No internal-email workaround.
- No SMS verification in the MVP.

## Users
- A user's name is two fields: first name and last name.

## Friends & Groups
- Friend requests must be accepted before two users become friends.
- Friend Groups are private lists owned by one user (e.g. "Close Friends", "Work Crew"). Group members don't see the group and don't know they are in it.
- A group is NOT a shared space: it has no chat, no album and no activities of its own.
- Only confirmed friends can be added to a group.
- Friends are searched by phone number.
- When a friendship ends, the two people are removed from each other's private groups and visibility lists, and pending invites/requests between them are cancelled. Plans they already joined stay as they are.

## Activities (plans)
- You create a plan, not a group. A plan can start with only a title.
  Date, time, location and invited people are all optional at creation and can be added later.
- Details the creator didn't set can be proposed by people who want to join the plan.
- The people invited to an activity are the "group" of that activity only. Don't mix them with Friend Groups.
- Inviting a Friend Group = invite the people who are in the group at that moment (a one-time shortcut). Later changes to the group don't affect the activity.
- Visibility by Friend Group is live: adding or removing someone from the group immediately changes what they can see.
- The host (creator) approves or declines every join request.
- Any participant can leave an activity.
- The host can cancel an activity. All participants are notified.
- The album of an activity is visible only to its confirmed participants.
- A plan opens as an overlay on top of the calendar: a bottom sheet on mobile, a centered modal with a dimmed page behind it on desktop. It has its own URL (e.g. /homepage?plan=ID) so it can be shared by link.
- A cancelled plan is shown to its participants as cancelled (greyed out). It doesn't appear in history or albums.
- When requesting to join, a friend can suggest a date, time or location. The host decides whether to update the plan. No voting in the MVP.
- Only the host can invite people.
- Anyone who can see a plan can see its confirmed participants. Pending invites and join requests are visible only to the host.
- When the host changes the date, time or location, participants are notified.
- Someone who left a plan or was declined can request to join again, with only one pending request at a time.
- A plan's album (photos and notes) opens on the plan's date: content can be added only from that date onward. A plan without a date has no album yet.

## Free time
- A user's free time slots can't overlap each other.

## Overlap (heatmap)
- Homepage calendar heatmap: by default it includes all friends whose free time I'm allowed to see. A filter above the calendar narrows it to a Friend Group or to specific friends.
- In plan creation: after the host picks invitees, show when all of them are free.

## Notifications
- All requests and updates (friend requests, activity invitations, join requests, cancellations) appear in a notifications panel that opens as an overlay (bell icon) on top of the current page.
- It is not a separate page.
- MVP: in-app notifications only. No push, no email.

## Database design rules
Design the database as a relational model normalized to 3NF:
- No arrays or lists inside a column. Every many-to-many relationship gets its own junction table.
- A date is one DATE / TIMESTAMP column, never separate day/month/year fields.
- Every table has a primary key. Junction tables use a composite key, unless the row has its own lifecycle (a status that changes) — then use a surrogate id.
- The foreign key goes on the "many" side. A 1:1 relationship = FK with UNIQUE.
- Don't store derived values (counts, "is past", overlaps) — compute them in queries.
- Closed value lists (statuses) are enforced with CHECK constraints.
- Permissions are enforced in the database with Row Level Security, not only in the UI.

## How to work with us
- Build step by step. Before each step, propose a short plan and wait for our approval.
- If something in the spec is unclear, ask us instead of deciding.

## Answered questions
- SPEC.md section 3.4 (Shared Albums & Activity History) is the last section of the spec.
- The database is rebuilt from scratch for the new design (the cloud database holds test data only).
- The DSD in docs/DSD.md is approved.
