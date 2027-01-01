# EduCentrex mobile app

React Native CLI (0.88) + TypeScript app for the school admin, principal, teachers and staff. It uses the same backend as the website.
Parents and the super admin are not in the app.

## What you need

- Node 22.13 or newer. This computer keeps Node 20 for the backend and web, so a portable Node 22 sits in `E:\tools`. In each new terminal:
  `$env:Path = "E:\tools\node-v22.23.5-win-x64;$env:Path"`
- JDK 17, Android SDK (`ANDROID_HOME`), an emulator or a phone with USB debugging.
- The backend running on port 5000, with its MongoDB (`docker ps`).

## Run

```powershell
cd E:\School\school-manager\school_mob_app
npm install                 # first time
Copy-Item .env.example .env # first time
npm start                   # terminal 1: Metro
npm run android             # terminal 2: build, install, open
```

`.env` is read when the app is built, so rebuild after changing it.

- Emulator: `LOCAL_ORIGIN=http://10.0.2.2:5000` (this computer).
- Real phone on the same Wi-Fi: `LOCAL_ORIGIN=http://<this computer's IP>:5000`, and allow port 5000 in the Windows firewall.
  Run `adb reverse tcp:8081 tcp:8081` for Metro.

## Check

`npm run check` runs the type check, lint and tests. No test reaches a real server.

## Layout

```
src/
  App.tsx            start up: fresh-install guard, restore sign-in
  core/              config, network, storage, session, realtime, theme, utils
  features/<name>/   api, model, ui
  navigation/        stack, bottom bar, live updates
  shared/ui/         the design's building blocks
```

## Security

- Tokens are kept in the Android Keystore / iOS Keychain, never in plain storage; old ones are cleared on a fresh install.
- A 401 refreshes once for all waiting requests and retries; a refused refresh, a closed account or a suspended school signs out.
- Plain HTTP works only in debug builds. A staging or production build requires an `https` `SERVER_ORIGIN`.
- Android backup and device transfer of app data are off.
- Debug logs blank passwords, tokens and codes; release builds log nothing.
- Menus follow the school's Permissions; the server checks every request again.

## Built so far

Sign in, forgot password, home for teacher / staff / admin, marking yourself present, a teacher's periods, calendar, notifications, More
(with board / branch switch), live updates.

CW & HW (`features/classwork`): a teacher writes class work and homework per subject, with photos from the camera or the gallery
(`react-native-image-picker`; a native package, so rebuild the app after pulling). Class teacher, mother teacher and helper write for their class too.

Pages that work like the website: Students (list, search, detail), Attendance (admin day page), My class (teacher: students and the
attendance sheet), My leave, Chat (with the school's people and the parents, and the Reports for the admin and the principal, `docs/chat.md`).

Every other More page shows the school's data (list, figures, details on tap) through one screen, `src/features/pages`: a page is a
`PageDef` in `defs/` (endpoint + how to show it) added to `registry.ts`. Since 2026-12-12 a row or a page can also change things: an action gives an
`AskSpec` (boxes, checks, what is sent) and `shared/ui/AskWindow.tsx` draws the window. The accountant's and the receptionist's work is done that way
(docs/accounts.md, docs/inquiries.md). `range` puts the date line on a page. Bulk upload is not in the app on purpose.

## Before a release

What Google Play needs is in `docs/play-store.md`. A release is signed with the upload key when `EDUCENTREX_UPLOAD_*` are set (`android/app/build.gradle`),
otherwise with the debug key, for phone tests only. There is no iOS build yet.

History (`features/history`, docs/history.md): every page's header has a History button (for whom the school lets see it) that opens who
changed what, with their role, the time and each field before → after; an opened row of a list page has one for that record. A new screen
gets its line in `features/history/scope.ts`.
