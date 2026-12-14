# Login activity

The school admin and the principal see, for every teacher and staff member: whether they are online, when they last signed in and how
long they used the software. Web: People > Login activity (`/login-activity`). App: More > People > Logins.

## What is kept

One `LoginDay` per person per Indian day (`backend/src/main/loginActivity`):

- `firstAt`, `lastAt`: the first and last time they were heard from that day.
- `minutes`: active time, and `hours`: the same minutes by the hour of the day in India.
- `logins`: each sign-in (password, invitation accepted, password reset), with `web` or `app`.

Kept for teachers, principal, accountant, receptionist, management and other staff. Not for the school admin, parents or students.
Old days drop off after 400 days. No pages visited and nothing typed is kept.

The record belongs to the school itself, so a person who works in two mediums or branches has one total.

## How active time is counted

Every screen of a watched person says "I am in use" once a minute (`POST /login-activity/ping`). A minute is counted once, however many
tabs and phones say it.

- Web (`hooks/useActivityPing.ts`): only while the tab is in front and the mouse, keyboard or touch was used in the last 3 minutes.
- App (`navigation/useActivityPing.ts`): while the app is on the screen.

A person is **Online** when heard from in the last 3 minutes. The ping is a quiet save: no History line, no bell, no live refresh
(`realtime/dataChanges.ts`); the admin's open list reads again each minute.

## The page

The days and the tab (All, Teachers, Staff) choose everything on it:

- Figures: online now, used the software, did not use it, average time of those who used it.
- **Day by day** (more than one day chosen; a bar a month past two months) and **Time of day** (which hours it is used).
- Each person with a bar of their time beside the longest; sorted A to Z by name, or most active, least active, last seen.
- One person: total, days used, average a day, the two charts for the last 30 days, and each day with its sign-ins.

The charts are plain bars of their own (web `components/loginActivity/BarChart.tsx`, app `shared/ui/BarChart.tsx`).

## API

- `GET /login-activity?from=&to=` (today when left out, at most a year): `summary`, `people`, `hours` (per group) and `trend` (each day, per group).
- `GET /login-activity/:userId?from=&to=`: the person's days, newest first.

## Limits

- Counting starts when this is deployed. Before that only the last sign-in (`User.lastLoginAt`) is known.
- A session stays signed in for up to 30 days, so most days have use without a sign-in.
