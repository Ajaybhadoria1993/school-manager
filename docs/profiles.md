# Profile photos and Settings > School / Personal details (asked 2026-11-27)

The user (Hinglish, summarised): onboarding already takes the school's logo; on step 3, where the person's details are taken, offer an
optional profile photo. After sign-in, Settings has a **School details** tab (change or upload the logo) and a **Personal details** tab (edit
the details). Adding a teacher offers a photo; a signed-in teacher edits their details and photo in Settings. The same for staff.

## What each person does

| Who | Where | What |
| --- | --- | --- |
| School admin, registering | Onboarding > Your profile | **Your photo** (optional) |
| School admin | Settings > School details | Logo (upload, change, remove) and the school's details (the same boxes as School Details) |
| School admin | Settings > Personal details | Photo; name, role in the school, mobile, alternate mobile. Email is read only |
| School | Add teacher, Add staff | **Photo** (optional), saved right after the person is made |
| School | Teacher page, Change teacher, Change staff | See, change or remove the photo |
| Teacher | Settings > Personal details | Photo; name, mobile, gender, date of birth, address, qualification, experience |
| Staff | Settings > Personal details | Photo; name, mobile, gender, date of birth, address (and qualification, experience if they teach) |
| Parent, student, super admin | Settings | Appearance only |

Teachers and staff **only read** their sign-in email, role, employee code, designation and joining date: the school decides them.

The school's own fields (Teachers and Staff > Manage fields) that it asks of the person are read there too, under **From your school** (web)
and **My details** (app), with "-" for one not answered. The app's Teachers and Staff lists show them when a person is opened. Manage fields
itself is on the website only.

The top bar shows the person's photo (their initials without one).

## Rules

* A photo is optional, PNG / JPG / WebP (checked by the first bytes), at most 300 KB; the browser shrinks it to 480 px first. It saves as
  soon as it is chosen (on the Add pages: when the person is added). A photo that fails never undoes the person.
* Never at a public address: it comes as a `data:` address inside the answer to someone who may see it.
* One person, one photo: a staff member who also teaches, and a teacher of two mediums, show the same one on every page.
* With only `teachers.add` / `staff.add`, a photo can be given to someone who has none; replacing or removing takes `edit`.
* A mobile number that is there is not emptied by its owner; a teacher's stays unique in the school. Only changed boxes are sent.
* Details are changed only in an approved school; the photo also during onboarding.
* The logo can now be changed after approval (it was refused before), not while the application is with the platform team; every medium of
  the school shows it.

## Teacher's resume (asked 2026-11-27)

"When a teacher is added we ask for their resume: give an option to upload it."

* Optional. **Add teacher** (saved right after the teacher is made), the teacher's page and **Change teacher** (upload, replace, download,
  remove), and the teacher's own **Settings > Personal details** (also a staff member who teaches). Not for other staff.
* PDF or Word (.pdf, .doc, .docx), checked by the bytes. A Word file at most 2 MB; a PDF up to 10 MB, compressed to within 2 MB (docs/file-storage.md). Saved one per teacher; the same one for a teacher of two
  mediums. Never at a public address: downloaded after sign-in.
* Who: see and download with `teachers.view`, `teachers.add` or `teachers.edit` (like the teacher's page); upload where there is none with
  `teachers.add`; replace and remove with `teachers.edit`; the teacher their own. Other teachers and parents never.
* API: `GET|PUT|DELETE /staff/teachers/:id/resume`, `GET .../resume/file`; `GET|PUT|DELETE /profile/resume`, `GET /profile/resume/file`
  (field `resume`). Model: `TeacherResume`.
* Not built: resumes in the bulk upload, a preview on the screen, older versions.

## API

* `GET|PUT /profile` the signed-in person's details; `GET|PUT|DELETE /profile/photo` (field `photo`).
* `GET|PUT|DELETE /staff/teachers/:id/photo` and `/staff/members/:id/photo`.
* `PUT|DELETE /onboarding/logo` now also for an approved school.

Model: `PersonPhoto` (profile/models), keyed by the record it is of (`user`, `teacher`, `staff`).

## Decisions (not confirmed by the user)

* Which details a teacher or staff member may change themselves (above); the school's own extra fields are not on Settings.
* A change applies at once: nobody approves it and the school is not told.

## Not built

Photos in the teacher and staff lists, photos on the platform team's review page, a photo for parents, changing the sign-in email or the
password from Settings.

## A teacher's documents and profile card (2026-12-05)

The teacher's page (Overview) has the record at the left and a **Profile** card at the right, like a student's: how complete it is, the joining documents with a tick for those received, **Upload** for the others, and the details still missing (**Add** opens Change). The resume moved into this card from the Job box.

**None is compulsory.** The teacher's list (`TEACHER_DOCUMENTS` in `staff/services/personDocument.service.ts`): Aadhaar card, PAN card, address proof, Class 10 and 12 certificates, graduation and post graduation degrees, B.Ed / D.El.Ed, CTET / TET, experience certificate, relieving letter, last salary slip, bank passbook or cancelled cheque, PF / UAN details, police verification, medical fitness, signed joining letter; with the photo and the resume. A staff member who does not teach has the same without B.Ed and CTET / TET, and with a driving licence (`STAFF_DOCUMENTS`). The school cannot yet add its own to these lists.

- One file each, PDF / JPG / PNG / WebP, kept within 2 MB (checked from the file's bytes; docs/file-storage.md).
- **Their own** (2026-12-05): **My documents** (`/my-documents`, menu > My work) for teachers and staff with a login. They see what has come, download, upload and upload again; **removing is the school's**. A teacher has the resume there too. API: `GET /profile/documents`, `GET` / `PUT /profile/documents/:key`; a login with no teacher or staff record (the school admin) gets `PERSON_NOT_FOUND`.
- **The school's pages**: a teacher's are on their page (above); a staff member's are on their page too (`/staff/:id`; an older notification's link `/staff?documents=<id>` leads there).
- API: `GET /staff/teachers/:id/documents` and `GET /staff/members/:id/documents` (whoever may see the person); `GET` / `PUT` / `DELETE .../:key` for whoever may add or change them (remove: change only), because these papers carry Aadhaar, PAN and bank numbers.
- `PersonDocument` model, school-owned, year-free, one per teacher or staff record and key; someone with records in two mediums, or a staff record and a teacher record, has the same papers on all.
- The school's bell says who uploaded what (docs/notifications.md > Activity); open pages refresh by themselves.
- A teacher who has left: the files can be downloaded, the buttons are off. A past year is only looked at.
- Not built: the school's own document names, the school approving or rejecting what a person uploaded, uploading from a phone by QR.
