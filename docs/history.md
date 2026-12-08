# History: who changed what, and when

Asked by the owner on 2026-12-08: the school has several roles, each with its own permissions, but nothing showed who changed a record. If
something is changed, the school must be able to see whether reception or the admin did it, with the name, role, date and time.

## What is kept

`backend/src/main/history/services/recordHistory.ts` is mounted once in `app.ts`, next to the live-screens signal and the bell. It keeps
**every successful save** (POST, PUT, PATCH, DELETE) made by a signed-in person of a school, including a parent from the app. One
`ChangeLog` row per save:

| Field | What |
|---|---|
| `by` | name, role and role label **as they were at the time** (a later rename does not rewrite the trail) |
| `at` | when (server clock) |
| `area` | the module: the first part of `/api/v1/<area>/…` |
| `did`, `detail`, `link` | in words. The bell's `RULES` (`notifications/services/activity.ts`, `describeSave`) are used where they name the save ("admitted a student", with the student's name). Anything else reads in plain words from the address ("changed special days"). |
| `recordIds` | the ids in the address, a new record's id from the answer, and `…Id` / `…Ids` in the body |
| `fields` | the values sent, one level deep ("address › city"). Passwords, OTPs, codes, photos and files are **never** kept. Aadhaar, account numbers, IFSC, PAN and UPI are kept only as "(hidden)". Ids are left out, because they are already the records. At most 20 fields, each value at most 120 characters. |

**Not kept:** reads; a refused save; the platform's own work (super admin); the quiet modules of `realtime/dataChanges.ts` (`isQuietSave`:
sign-in, one's own bell, chat, phone uploads, and POSTs that only read).

The row is written after the answer has gone out (`HistoryService.later`). A log that fails to write is reported and never undoes the save.
Rows are never changed or deleted. The model is year-free (see `YEAR_FREE_MODELS`) and tenant-scoped.

**Older saves:** the trail starts on the day this was deployed. Saves made before it are not in the panel.

## Who sees it

`GET /api/v1/history?areas=students,fees&record=<id>&before=<id>&limit=30` is open to the school admin and the principal always. Any other
kind of person needs `history.view`, which the school ticks on the Permissions page ("Change history"). The receptionist has it by default (owner,
2026-12-08). Everyone else is off until the school ticks it.

Parents' saves from the app (a leave request) are kept too, with the parent's name and the role Parent (owner, 2026-12-08).

## Before and after

The owner asked on 2026-12-08 that the panel show what a field was and what it became. `history/plugins/trackChanges.ts` is applied by
`tenantScope`, so it covers every school model without each module doing anything.

recordHistory opens an `AsyncLocalStorage` store (`saveContext`) for each save request and closes it when the answer goes out. While the store
is open:

- **`doc.save()`**: a record read during the save is remembered as it was (`post init`). Before it is saved, it is compared with how it is now.
- **`updateOne`, `updateMany`, `findOneAndUpdate`, `replaceOne`**: the matching records are read before and again after, and compared.
  - This happens only when the filter names one school.
  - `updateMany` is compared only when it touches 20 records or fewer.
  - At most 40 updates per request are read twice.
- New records are not compared; their values are in `fields`. Deletes say "removed" with no diff.
- Not tracked: `ChangeLog`, `Notification`, `ChatMessage`, `AdmissionCounter`, `PhoneUpload`.
- Keys left out: `_id`, `__v`, `tenantId`, `createdAt`, `updatedAt`, and lower-cased copies (`…Key`).
- Values are compared three levels deep. Arrays of objects with up to 10 items are compared item by item ("guardians › 2 › relation").
- At most 60 changes are kept per save.

When the log is written (`readableChanges`):

- An id becomes the name of what it points at. "Class 5 → Class 6" is looked up in SchoolClass, Section, Department, AcademicYear, Subject,
  Teacher, StaffMember, Student, Guardian, TransportRoute, CrewMember and Vehicle.
- A date with no time reads as the day. A moment reads in Indian time.
- Secrets are dropped. Personal numbers read "(hidden) → (hidden)".
- A change that reads the same both ways is dropped.

Outside a save request (reads, scripts, jobs, anything that runs after the answer) the hooks do nothing.

**Not covered:** the `User` model is not school-scoped, so a login's own email or name is not diffed. The Teacher or StaffMember record is.
Records changed by a file upload may lose the request store, because busboy's stream events run outside it; such a save still has its sent
values.

## The panel

The History icon in the top bar (`FrontEnd-React/src/components/layout/HistoryButton.tsx`) is on every page for whoever has `history.view`.
It opens a panel on the right:

- The first tab is the open page's own history (`utils/historyScope.ts`):
  - A page about one record (a student, their fees, a teacher, a class) shows every save that touched that record, in any module.
  - A list page shows its own modules.
  - Any other page shows the whole school.
- **Whole school** shows everything.
- Rows are grouped by day (Today, Yesterday, a date). Each row shows the person's initials, their name, their role, the time, what they did,
  and a **Changes (n)** button. It shows each changed field as "old → new", with the record's kind when one save changed several kinds of
  record ("Guardian · Mobile"). A new record shows the values sent instead.
- **Show older** loads the next 30.
- A save anywhere marks the panel stale (`realtime/liveData.ts`), so an open panel shows a new line without a refresh.

**A new page:** add its address to `PAGES` in `utils/historyScope.ts` with its API areas. A new module needs nothing on the backend.

## The mobile app

Added 2026-12-08 at the owner's request ("mobile app par bhi").

- **Every header:** `PageScreen` draws `HistoryButton` (`school_mob_app/src/features/history/ui/HistoryButton.tsx`). The home header has it
  too, beside the bell. Like the website, it shows only for whoever has `history.view`.
  - The button reads the navigation's contexts, not its hooks, so a screen drawn without a navigator (a test) simply has none.
- **Which saves:** `features/history/scope.ts`, by the screen's route and params:
  - A screen about one record (Student, StudentFees, Event, ClassTimetable, ExamTimetable, PersonDocuments) shows that record.
  - A list screen, or a `Page` by its menu title, shows its modules.
  - Anything else shows the whole school.
  - Forms that add something, chat, notifications and one's own pages (My leave, My salary, My letters, My documents) have no button.
- **History screen:** two tabs, the page's own and Whole school. Lines are grouped by day, each with name, role and time. **Changes (n)**
  shows old → new. 30 more load when the foot of the list is near, and the screen reads again on any save.
- **Rows of list pages:** an opened row of a list page (`features/pages`, such as Teachers, Staff, Inquiries or Vehicles) has a **History**
  button when the row is a real record.

**A new mobile screen:** give its route a line in `historyScopeOf`. Without one it shows the whole school.
