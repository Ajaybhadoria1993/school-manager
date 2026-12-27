# Student pickup

The school records who took each child home from the gate, once a school day, in the running year's register (`StudentPickup`,
`backend/src/main/studentPickup`).

## Who

* The **school admin and the principal** see the register and record pickups themselves (2026-12-27, the owner: "admin side bhi rakho";
  before, they only read the register).
* Anyone else the school chooses on the Permissions page: `pickup.view` (the list of students), `pickup.release` (record a pickup),
  `pickup.register` (the register). A peon starts with the first two. Teachers can be given them too.
* Parents read their own child's pickups in the parent app.

## Recording a pickup (web, 2026-12-27)

**Pickup** at the top of the page (or **Release** on a row of the student list) opens one window:

1. Type the child's name or admission number. Every child who matches is listed with the class and the **father's name**, so two
   children of one name are told apart. A child picked up today says so.
2. The chosen child shows with their photo, and **each parent and guardian with the photo the school saved** on the student's page
   (a drawn man for the father, a woman for the mother, when there is none), so the person at the gate sees the real parents.
3. **Who has come?** One of those parents (their saved name and relation are kept, whatever is typed: `guardianId`), or **Someone else**:
   their name, the relation (grandparent, uncle, driver... or "Other relation" with its own box) and, optionally, a mobile number.
4. An optional **photo of the person, with their permission**, and an optional note. **Save pickup.**

The parent hears it at once (`pickup.released`: "Picked up: Asha Verma. By Ravi Verma (Father) at 3:34 PM.", which opens the app's
Pickup page). A child is picked up once a day (409 `PICKUP_ALREADY_RECORDED`, a unique index settles two taps).

## API

`GET /student-pickup/classes` · `GET /student-pickup/students?q=&classId=&sectionId=&page=&limit=` (with `fatherName`) ·
`GET /student-pickup/students/:id/family` (`pickup.release`: the child, the parents' names, relations and photos, today's pickup; no mobile
or address) · `POST /student-pickup/students/:id/release` (multipart: `pickedUpByName`, `relation`, `guardianId`, `mobile`, `note`, `photo`;
400 `PICKUP_GUARDIAN_NOT_FOUND` for a parent who is not the child's) · `GET /student-pickup/register?date=` (rows carry `byParent`) ·
`GET /student-pickup/register/:id/photo`.

Parent app: `GET /parent/children/:id/pickups?page=` (newest first, 20 a page, every year) and
`GET /parent/children/:id/pickups/:pickupId/photo`. They need no parent permission: a parent always sees who collected their own child
(a new parent permission would start off for schools that have saved their parent permissions).

## Screens

* Web: `pages/studentPickup/StudentPickup.tsx`, the window `components/studentPickup/PickupDialog.tsx`. A picked-up row of the student list
  and every row of the register have **Preview** (`PickupPreview.tsx`): the child, who came (marked **Parent**), the relation, the time, the
  mobile and note, who handed over, and the photo of the person (or "No photo was taken"). The photo opens for the register's readers and
  for those who record pickups (`pickup.register` or `pickup.release`). A tab's count shows only once that tab is read.
* Parent app: **Pickup** (Home shortcut and More): each day the child was handed over, the time, who came and how they are related, who of
  the school handed the child over, and the photo full size (`features/pickup/`).
* Staff app: the register page (read only) marks a parent too. Recording a pickup in the staff app is not built.
