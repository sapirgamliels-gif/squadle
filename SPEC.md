# Product Requirements & Feature Specification

## 1. Product Overview

A mobile-adapted web application designed for groups of friends to effortlessly coordinate meetups, share availability, and preserve shared memories. Instead of getting lost in endless, disorganized group chats, users can visualize everyone's free time on a shared calendar, immediately identify when the most friends are available, and seamlessly turn overlapping free time into real-world activities.

## 2. Pages, Routing & Authentication

### 2.1 Route Protection & Redirect Rules

Root Route (/): Automatically redirects authenticated users to /homepage and unauthenticated users to /login.

Protected Routes (/homepage, /profile): Require an active authenticated session. If a user is not logged in, they are automatically redirected to /login.

Public Auth Routes (/login, /register): Accessible only to logged-out users. If an already logged-in user navigates here, they are redirected to /homepage.

### 2.2 Page Breakdown

/register (Registration Page):
- Inputs: Full Name, Phone Number, Password.
- Behavior: Validates that the phone number is unique and properly formatted, creates the user account, automatically logs the user in, and redirects to /homepage.

/login (Login Page):
- Inputs: Phone Number, Password.
- Behavior: Authenticates the user credentials, establishes a session, and redirects to /homepage.

/homepage (Main Shared Calendar):
- Real Calendar Grid: Renders an accurate month-view calendar displaying the actual days of the current month.
- Time Navigation: Users can navigate forward and backward between months to view both future dates (for planning and availability) and past dates (for viewing activity history and albums).
- Interactive Day Cells: Displays indicators for scheduled activities, the user's own free time slots, and friends' visible free time. Clicking a day opens the day's details and creation actions.

/profile (User Profile, Friends & Groups):
- Profile Management: Users can edit their full name, update their phone number, and upload/change their profile picture.
- Friend Connections: Users can search for other users by phone number and send a friend request. Once the recipient accepts the request, both users are mutually added to each other's friend lists.
- Custom Friend Groups: Users can create and manage multiple custom groups of friends (e.g., "Close Friends", "Work Crew", "Weekend Squad"). These groups serve as quick-select presets when defining who can see availability slots or who is invited/granted access to an activity.

## 3. Core Features & User Flows

### 3.1 Shared Social Calendar & Overlap Detection
- Unified Calendar View: Users interact with a mobile-first calendar interface displaying their personal availability, friends' shared free time, and scheduled group activities.
- Availability Heatmap / Overlap Indicator: The calendar highlights dates and time slots where 2 or more selected friends are mutually free, making it easy to spot the best time to meet up.

### 3.2 Use Case 1: Creating & Managing a Specific Activity
When a user has a plan for a meetup, they can create a structured activity directly on the calendar.

Date & Time Selection:
- Tapping a specific day on the calendar automatically populates the Day, Month, and Year.
- The creator selects the Time of the activity during creation.

Location Selection:
- The creator sets the Location when creating the activity (can still be edited/updated later if plans change).

Privacy, Invitations & Host Approval:
- Direct Invites: The creator can directly invite individual friends or entire Friend Groups to the activity.
- Visibility Controls: The creator defines who can view the activity on their calendar and ask to join (selecting specific Friend Groups, individual friends, or all friends).
- Host Approval for Join Requests: Friends who have visibility—especially those who have marked themselves as free during that time—can send a request to join. The host (creator) of the activity must explicitly accept or decline each join request before the friend is added as a confirmed participant.

Leaving an Activity:
- Any participant who has joined an activity has the option to Leave Activity at any time, which removes them from the confirmed attendees list (and updates their status/access accordingly).

### 3.3 Use Case 2: Passive Availability Sharing ("Free Time" Slots)
When a user wants to hang out but doesn't have a specific plan in mind, they can broadcast their availability.
- Marking Free Time: Users select a date and time window on the calendar to mark themselves as "Free."
- Granular Audience Selection: For each free time slot, the user chooses exactly who is allowed to see their availability by selecting one or more Friend Groups, individual friends, or their entire friend list.

Converting Overlapping Free Time into Activities:
- When 2 or more users have open free time slots on the same day/window (and have visibility into each other's availability), any one of those users can initiate and create an activity from that overlap and invite the other available friends.
- Invited friends can then accept the invitation to join the newly formed activity (or leave later if their plans change).

### 3.4 Shared Albums & Activity History
Every meetup serves as a lasting memory preserved directly within the calendar.
- Calendar Archive: Past activities remain saved on the calendar on the date they occurred, acting as an interactive timeline and history of friend group meetups.
- Collaborative Media & Notes: Every activity initializes with an empty album. During and after the event, any user who participated in that specific activity can upload photos and write shared notes/captions into the activity's album.
- Access Control: Only confirmed participants of the activity have permission to view and contribute to its album and notes.
