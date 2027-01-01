# EduCentrex Parent

The parent's app (React Native CLI, not Expo). A parent types their mobile number,
gets a code on WhatsApp and sees their child: attendance, CW & HW, time table,
exams and marks, report card, performance, school bus with live map, fees, leave,
holidays and notifications. They can also chat with the class teacher, the
receptionist and the accountant, and report or block a person who writes badly
([../docs/chat.md](../docs/chat.md)).

Sign-in rules and the backend routes are in [../docs/parent-app-login.md](../docs/parent-app-login.md).
What Google Play needs for a release is in [../docs/play-store.md](../docs/play-store.md).

## Run it

Needs Node 22.11 or later, JDK 17 and the Android SDK. The backend must be running
(`backend/`, port 5000).

```bash
cp .env.example .env     # first time only
npm install              # first time only
npm start                # Metro
npm run android          # in a second terminal
```

On this computer Node 22 is not the default. In PowerShell run this first:

```powershell
$env:PATH = "E:\tools\node-v22.23.5-win-x64;$env:PATH"
```

Only one Metro can use port 8081. Stop the school app's Metro before starting this one.

## Which backend

`.env` is read when the app is **built**, so rebuild after changing it.

| Where the app runs | `LOCAL_ORIGIN` |
|---|---|
| Android emulator | `http://10.0.2.2:5000` |
| Real phone, same Wi-Fi | `http://<computer's address>:5000` |

A release APK that talks to a local `http` backend also needs `-PallowCleartext=true`.

## Signing in while testing

The number must be a parent's mobile on a student who is active in a school. Without
`WHATSAPP_ACCESS_TOKEN` and `WHATSAPP_PHONE_NUMBER_ID` in `backend/.env`, no message
is sent: a development backend returns the code and the app shows it. With
`PARENT_TEST_OTP=000000` there, that is always the code (never on a live server).

Every number gets the same answer, so the app cannot be used to find out which
numbers are parents'.

## Checks

```bash
npm run check            # typecheck, lint, tests
```

## Folders

| Folder | What is in it |
|---|---|
| `src/core` | backend calls, session, theme, dates, money |
| `src/shared/ui` | buttons, cards, screens used everywhere |
| `src/features` | one folder per page (auth, home, attendance, diary, exams, bus, fees, ...) |
| `src/navigation` | the five tabs and the pages above them |

## Colour

This app is **purple** (2026-12-17), so it is never mixed up with the staff app (`school_mob_app`), which is blue. Every colour comes from
`src/core/theme/theme.ts`: `colors`, the `brand` tone (the app's own colour) and the `pink` tone (a category colour for leave and special days,
kept apart from the purple), the header and button gradients, and the shadows. A screen takes its colours from there, not from a hex of its own;
`__tests__/theme.test.ts` fails if a blue hex comes back. The splash colour is `android/app/src/main/res/values/colors.xml`.

## Not built yet

Paying fees online, saving or printing receipts and report cards, chapter photos in
the syllabus, and an iOS build.
