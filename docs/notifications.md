# Notifications (live, on a socket)

Some of these also reach parents on WhatsApp, for schools given that feature: `docs/whatsapp.md`.

Built 2026-11-04. Every signed-in person of a school has a bell in the top bar. New notifications arrive at once on a Socket.IO socket, with a toast. They are also kept in MongoDB, so a closed tab misses nothing.

## Who hears what

Rule: the people who run the school (school admin, principal) hear of **everything** that happens in it. **Nobody is told of what they did themselves.**

| Happening | Parent | Teacher | School (admin, principal) |
|---|---|---|---|
| Parent applies for leave | | Class teacher of the child: "Leave request: Asha Verma" | Yes |
| Parent takes a leave back | | Class teacher | Yes |
| Leave approved / declined | Child's parents: "Leave approved: Asha Verma" (with the note) | Class teacher (when the school answered) | Yes (when the class teacher answered) |
| A leave nobody answered, the day before it begins (2026-12-31, `leave.waiting` / `staff_leave.waiting`; once for each leave) | | A child's: the class teacher: "Leave tomorrow, not answered: Asha Verma" | Yes, and the staff who may answer it; several together are one line: "3 teacher leaves tomorrow are not answered" |
| Attendance saved | Only when their child was marked **absent** or **late**, once per change | Class teacher (when the school saved it) | Yes, with the counts |
| A teacher or staff member comes or leaves (their own button, or the school's QR; 2026-12-05, `person.came` / `person.left`) | | | "Meena Singh came at 8:40 AM" (post, "late by 10 min") and "Meena Singh left at 2:25 PM"; a later scan out says nothing more. The open sheets also refresh |
| A school vehicle goes over its speed limit (2026-12-14, `transport.speeding`; docs/transport.md > Speed), at most once in 10 minutes for a vehicle | | | "Bus 5 is going too fast: 58 km/h", the limit and the driver; opens Live tracking |
| A class's timetable published (`timetable.published`) | | The class teacher and subject teachers of that class | Yes (as activity) |
| A student admitted or moved into a class (`class.student`) | | That class's class teacher: "New student in your class: ..." | Yes (as activity) |
| The school marks or corrects a teacher's day | | The teacher (if they have a login): "Your attendance of 5 Nov is marked Leave", the note, by whom | |
| Diary written / changed | All parents of the class: "Homework in English" | The class teacher, when someone else wrote it | Yes |
| Today's diary not written (at the school's reminder time, docs/teaching-progress.md) | | Each teacher: "Write today's diary", their classes and subjects | |
| **Remind** pressed for one teacher on Teacher Daily Report (2026-12-30, `diary.reminder`) | | That teacher only: "Write today's diary" / "Write the diary of 29 Dec", what is not given | |
| A chapter's planned day is gone and it is not finished (told once) | | The subject's teacher and the class teacher | Yes |
| Test set / taken off | All parents of the class | | Yes |
| Marks entered | Parents of the children whose marks are new or changed: "Asha Verma: 15 / 20 in Mathematics" | | Yes, with the class average |
| Exam scheduled, changed (name, days, school hours), taken off | Everyone | Everyone | Everyone (but the admin who did it) |
| Exam timetable added for some classes | The children's parents of those classes: "Half-Yearly Exam: Class 5 timetable" | The class teacher and the subject teachers of those classes | Yes |
| Exam paper changed / taken away | Parents of the classes it is (still) for; a class taken off it is told it is taken off | Teachers of those classes | Yes |
| Exam marks entered | The parent of a child whose mark is new or changed ("Asha Verma: 42 / 50 in Mathematics", or "was absent") | The class teacher (when the school entered them) | Yes, with the class average |
| A class's results published by its class teacher (2026-12-31, kind `exam.marks`): "Results of Class 5 are published: Half-Yearly Exam" | No (they hear when the school sends the child) | No | Yes, and the staff with `exams.manage`; opens that class's Result |
| Exam duty (2026-11-27, `exam.duty`): a teacher put on duty in a room, taken off, or the room renamed | No | The teacher: "Exam duty: Room 101" (exam, days, "with Dev Patel"), "Exam duty taken off: Room 101", "Exam duty moved to Hall A"; opens their home | No (the school did it) |
| Holiday / event added, changed, taken off | Everyone of the school | Everyone | Everyone (but the admin who did it) |
| A joining letter made for a person with a login (`letter.sent`; docs/letters.md) | | The teacher (or the staff member): "Your joining letter is ready"; opens My letters | |
| Fee due in a few days, or still unpaid (the school's fee reminder, once a day, `fees.due` / `fees.pending`; docs/fees.md) | The child's parents, one line per child: "Fee pending for Asha Verma: ₹17,000"; opens the child's page | | |
| Class teacher changed | | The new one ("You are the class teacher of Class 5 - A") and the one before | Yes |
| Subject teacher changed | | The new one ("You teach English in Class 5 - A") and the one before | Yes |
| A promotion list sent for approval (2026-12-29) | | | "Meena Singh sent a promotion list for approval", the year and how many students; also whoever else may approve it (`promotion.approve`) |
| A promotion list approved, or sent back | | | Whoever made and sent it: "Asha Verma approved your promotion list" (or "sent your promotion list back", with the note); the admin and the principal too |
| The next academic year has started (automatically, at midnight) | | | "2027-2028 has started": how many moved up, are staying, left the school and are not promoted yet; also whoever prepares the promotion (`promotion.manage`) |
| The fees were carried over into it (2026-12-30; docs/fees.md) | | | "Fees for 2027-2028 are carried over from 2026-2027", with a reminder to change what is new before parents get their first fee reminder; also whoever may change the fees (`fees.manage`); opens *Fees > Fee structure* |
| Some students have special fees in it: their own fees, a concession or their own payment days (2026-12-30; docs/fees.md) | | | "7 students' special fees need your OK for 2027-2028"; the school admin (not the principal) and the people they picked by name, who also get it when they are picked later; opens *Fees > Special fees*. When someone decides, the others hear "Meena Singh confirmed students' special fees for the session" as activity |
| A teacher of the class asks for leave, takes it back, is answered, or is marked Absent / Leave today (`class.teacher_away`) | | The class teacher and helper of each class that teacher takes: "Neha Patel asked for leave", the days and the classes (never the reason); opens *Time table > Class time table* | |
| A chat message or a person is reported (2027-01-01, `chat.report`; docs/chat.md > Report and block) | | | "Ravi Verma (parent of Asha) reported a chat message from Meena Singh", the reason and the note; opens the Reports of Chat. Never the one it is about |

A staff member whose role may answer leave (Permissions) hears it on the bell too (2026-12-05): `leaves.decide` for a parent's request, its being
taken back and its answer; `staffleaves.decide` for a teacher's or staff member's request and its being taken back. Seeing only (`.view`) rings nothing.

A parent of **two children** gets a line (and a ring) for each of them, unless the words are the same, such as the homework of a class both are in (2027-01-02; before, only the first child was told of).

A child marked absent or late with a **reason** (2026-11-06) tells the parent the reason too. Saving the same thing again (attendance, diary, marks, an exam, a paper) tells nobody twice. Exams (2026-11-06): `Notify.exam*` in `events.ts`, the audiences `Audience.childrenOfClasses` and `Audience.teachersOfClasses`; a teacher's message names their classes and opens that class's Exams tab (`/class-work/:classId?section=&tab=exams`). Only open logins are told: a parent whose children have all left, or a teacher who left, hears nothing.

## Activity

2026-12-05 ("admin level par sab notification: school ke logon ne kya activity ki"). A save that has no message of its own gets one line for the people who run the school (`school.activity`): "Colleague admitted a student", with a name, count or amount under it. The one who did it hears nothing; a refused save says nothing.

The list is `RULES` in `backend/src/main/notifications/services/activity.ts` (mounted once in `app.ts`): students, teachers, staff, logins, fees, timetable publish, classes, subjects, transport, certificates, student pick up, permissions. **A new kind of save that the school should hear of is one more row there.** Not listed on purpose: settings and look-and-feel changes, documents' settings, letters, photos.

## How it works

- **Server**: `backend/src/realtime/socket.ts`. Socket.IO runs on the API's own port at `/socket.io`. The handshake carries the access token (`auth: { token }`). The socket is refused exactly when a request with that token would be, and the refusal's message is the error code (`TOKEN_INVALID`, `ACCOUNT_DISABLED`, ...). Each socket joins `user:<id>`, and its school's room for the live screens (below).
- **Model**: `Notification` (school-owned, tenantScope), one document per person. It is deleted after 90 days (TTL index).
- **Sending**: `backend/src/main/notifications/services/events.ts` (`Notify.*`) is called by the services after the action is saved. The people are looked up and told **after** the answer has gone (`NotificationService.later`), so a class of forty parents does not slow a Save. A failure is logged and never fails the action.
- **API** (`/api/v1/notifications`, any signed-in person):
  - `GET ?limit=&before=` returns `{ items, unread, hasMore }`, newest first.
  - `POST /:id/read` and `POST /read-all` return `{ unread }`. Every open tab of that person hears `notifications:unread`.
- **App**:
  - `hooks/useLiveNotifications.ts` runs in `MainLayout`. It puts a new notification on top of the bell's cache, shows a toast, and reads again what is open of the module it concerns (through the same queue as the live screens).
  - `realtime/notificationSocket.ts`: when the token is old it refreshes it like a request does and connects again; a closed account is not retried.
  - The Vite dev server forwards `/socket.io` (with `ws`).
  - The bell reads the server once when the app opens, then never polls.

## Live screens

Nobody has to reload: whatever anyone saves reaches every open screen of the school.

- **Server** (`realtime/dataChanges.ts`, mounted once in `app.ts`): after a POST, PUT, PATCH or DELETE that succeeded, the school's room hears `data:changed` `{ areas: ["<module>"], by }`. The module is the first part of the address. The signal carries no data; every screen reads through the API, with its own permissions. All mediums of a school are one room, the super admin has the platform's room, parents are in neither. POSTs that only read are listed there (`QUIET_PATHS`): add a new one.
- **School and platform** (2026-12-20): a school's save in `PLATFORM_AREAS` (onboarding, role change, subscription, its admin's profile) is told to the platform's room too; the super admin's save is told to the school it names in the address (`/tenants/:id`, `/plans/schools/:id`), or the one the controller puts in `res.locals.changedTenantId` when the address does not name it (role change answers). The administrator of a school that is not approved yet has a line (nobody else of it), so the waiting screen moves at once.
- **App**: `realtime/liveData.ts` says which cached reads a module makes stale; only what is on screen is asked for again. `realtime/refreshQueue.ts` gathers signals for 0.3 s, reads at most every 5 s, and waits while the tab is hidden. The tab that saved is not told again for the slice it saved with (`X-Socket-Id`, `realtime/ownWrites.ts`). After a break in the line everything on screen is read once more.
- **Who is signed in** (name, role, permissions, the school's name) is read again after a save in the session areas (`SESSION_AREAS`, `hooks/useLiveNotifications.ts`; the staff app has the same list in `navigation/useLiveUpdates.ts`).
- **A new module**: add its address to `BY_AREA` in `liveData.ts` (web) and in `school_mob_app/src/core/realtime/liveData.ts` (app), and give every query a `providesTags`. `realtime/__tests__/liveData.test.ts` and the app's `__tests__/liveData.test.ts` fail for a cached read no signal reaches.
- **A form that copies server data into its own boxes** must keep what was typed when the data is read again (`hooks/useMarksDraft.ts`, `ClassSubjectsEditor`, `ClassWeek`).

## Phone push

2026-12-15 (owner: "push notification aana chahiye phone me"). Every line that reaches a person's bell also rings their phones, in the parent app and the staff app (Android), also while the app is closed.

- **Where**: `NotificationService.send` (the one place the bell is written) calls `PushService.deliver` (`backend/src/main/notifications/services/push.service.ts`) after the lines are saved and sent on the socket. So every `Notify.*`, and the activity lines, reach phones with no change of their own. The same rule as the bell: only the people it was made for, never the one who did it.
- **Phones**: `DeviceToken` (one row per phone token, unique on the whole platform, gone after 90 days unused). After sign-in the app asks the phone for permission (Android 13+) and its Firebase token and posts it to `POST /notifications/devices` `{ token, app: "parent" | "staff" }`; every start of the app does it again, and Firebase's token refresh too. Signing out posts `/notifications/devices/remove`. A token belongs to one person: another login on the same phone takes it over, so a shared phone never rings for the first person. A token that Firebase says is gone is deleted after the send.
- **Message**: the bell line's title and body as the notification, and `data` { id, kind, link, childId } (all text). Android channel `educentrex_default` (made in `MainApplication`, high importance, so a banner and a sound). Tapping it: the parent app opens the page of the line (the same `targetOf` as the bell, `features/notifications/open.ts`) or the Notifications page; the staff app opens the page of the line too (2026-12-30, `targetOf` in its `features/notifications/open.ts`, the same as a press in the bell's list), on the day (`date=` in the link, else the day it came), the class or the child (`student=`) it is about; a line with no page in the app opens its Notifications page. A leave request opens Leave on its tab, an answer My leave, a diary reminder CW & Homework on that day.
- **Chat** (2027-01-01): a chat message rings the other person's phone too, though it is not in the bell (docs/chat.md). Its `data` has `kind: chat.message`, `fromId` and `fromName`; a tap opens that conversation, and a new message from the same person takes the place of their last one in the tray (`tag`). While the app is open the message comes as a card at the top of the screen (`shared/ui/banner.tsx` in both apps).
- **Server key**: `FIREBASE_SERVICE_ACCOUNT_BASE64` (base64 of the Firebase Admin service-account JSON; in Coolify it is a runtime variable, `deploy/docker-compose.coolify.yml` passes it). **Empty = no phone push and nothing else changes.** A push that fails is logged and never fails the action.
- **Firebase project**: the Firebase side of the Google Cloud project `edushiksha` (EduCentrex), Blaze plan (billing was already on; FCM itself is free), Analytics off. Two Android apps: `com.educentrex.parent` and `com.educentrex.school`. Each app's `android/app/google-services.json` (one file with both apps, from Firebase console > Project settings) is **not in git**; without it the app still builds but cannot receive push. The Gradle plugin is applied only when the file exists.
- **Foreground**: while the app is open the phone itself shows nothing. The bell counts the new line from the live socket. In the parent app every new line also shows as a card at the top of the screen (2027-01-02, `features/notifications/announce.ts`), and a press opens its page; in the staff app only a chat message does.
- **Switched off on the phone**: when the phone blocks the app's notifications, Chat says so and a press opens the phone's settings (`pushIsOff` in `pushService.ts`, both apps). The parent app says it on Home and Notifications too (2027-01-02). The phone is registered as soon as they are switched on.
- **Not built**: iPhone (APNs key and an iOS build), a switch to turn a kind off (the Android system setting for the "School updates" channel does it for now), a badge count on the icon.

## Not built yet

- **A school waiting for approval** has no live line (the socket refuses it), so its status page does not change by itself.
- **Two people editing the same thing**: in a marks box the typed value is kept and the one who saves last wins. In a class timetable or subject list, when someone else's save changes that same one, your unsaved edits are replaced by theirs.

- **Several API instances**: they need the Socket.IO Redis adapter, so a push reaches sockets held by another process. One instance needs nothing.
- **Phone push on iPhones**: Android only so far (APNs key and an iOS build are needed).
- **Platform super admin**: has no bell.
- **Saving a whole allotment list** (the timetable's bulk save) tells nobody. Only the one-subject change and the teachers box's Save on Timetable & teachers do (a new main teacher: `subject.assigned` "You teach ..."; a new backup teacher: `subject.assigned` "You are the backup teacher of ...").
- **Choosing what to hear**: there is no switch to turn a kind of notification off. The app shows at most four toasts at a time.
