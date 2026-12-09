# Change requests (upload lock)

Built 2026-12-08. The owner asked for it in these words: "upload kro to pucho are u sure ... na hi change hogi na hi delete, uske liye admin
ki permission leni hogi ... admin side ek tab banao Request ka ... same for result".

## The rule

Some things can be given only once. After that, changing or deleting one needs a **request** that the school admin accepts.

- **Locked:** these things are locked once they are given:
  - documents: student, teacher and staff papers, front and back sides
  - the resume of a teacher and of an inquiry person
  - CW/HW photos (taking one off)
  - a child's exam marks
  - the out-of of a marks sheet once any child has marks
- **Not locked:**
  - profile photos
  - class-test marks (`TestsPanel`)
  - the words of the diary, which keep their own edit rule (docs: diary edit rule)
- **Asked first:** before anything is uploaded or saved, an **"Are you sure?"** window says it cannot be changed or deleted without the
  school admin's permission. On mobile this is an `Alert`.
- **Who decides:** the **school admin** is never locked and never asked. The **principal** is the same only when the admin turns on
  *Permissions > "Principal can accept or decline requests"* (`RequestSetting.principalMayDecide`, stored on the root school).
  The session carries this as `decidesRequests`.
- **One request, one change:** an accepted request allows **one** change and is then marked `used`. Changing it again needs a new request.
- **Front and back:** every paper has an optional **back side**. Its row shows once the front side is given. Files are stored with
  `side: "front" | "back"`, and `?side=back` is added on the file routes. Old files have no side and count as front.

## API (`/api/v1/requests`)

| Route | Who | What |
|---|---|---|
| `POST /` `{kind, targetId, part, reason}` | anyone who works there | ask. 409 `NO_REQUEST_NEEDED` for a decider, `REQUEST_ALREADY_OPEN` for a second open one |
| `GET /mine` | askers | own requests, newest first. A page works out each thing's lock from this |
| `GET /?status=pending\|all` | deciders | `{items, pending}`, newest first |
| `POST /:id/decide` `{approve, note?}` | deciders | accept or decline. The asker gets a notification |
| `GET/PUT /settings` | read: all; write: school admin | `principalMayDecide` |

`kind` and `part` together say what the request is about:

| kind | targetId | part |
|---|---|---|
| `student_document` | student id | document key, or `key:back` |
| `person_document` | teacher record (lowest) or staff record | document key, or `key:back` |
| `person_resume` | teacher record | `resume` |
| `inquiry_resume` | inquiry person id | `resume` |
| `diary_photo` | diary file id | `photo` |
| `marks` | paper id | student id |

Every locked change goes through `ChangeRequestService.unlock` (or `unlockAll` for several things at once). It returns at once for a
decider. For anyone else it uses up an accepted request, or refuses with **409 `CHANGE_NEEDS_REQUEST`**. The server writes the title
and detail the admin reads (`services/describe.ts`), for example "Student's Aadhaar card of Asha Verma · Student · Class 5 · Adm. no. A1".

## Screens

- **Web:**
  - A **Requests** page (`/requests`, menu People > Requests, shown to deciders only) with Waiting and All tabs, and Accept / Decline.
  - A locked thing shows **Request** in place of Upload again or Remove. Request opens "Send request to admin" with a reason box.
    While the request waits, the thing shows **Request sent**.
  - Hook: `useChangeLock(needed)`. It makes one read of `/requests/mine`, and only when something given is on the page.
- **Mobile:**
  - More > People > **Requests** (deciders), using `features/requests`.
  - On a locked thing, "Request to change" appears in place of a new photo. This covers documents, the lock on a CW/HW photo, and the
    per-child marks lock.
  - Saving an inquiry person with a resume asks "Are you sure?" first.

## Known limits

- Taking off a CW/HW photo is saved with the diary, so it uses one of the diary's own edits; a diary with no change left
  (`DIARY_LOCKED`) stays so. A CW photo can be taken off any day; a HW photo only until the next school day (`HOMEWORK_CLOSED`,
  docs/teaching-progress.md), even after a request is accepted.
- Not browser-checked or phone-checked yet. The APK has not been built (the owner asked to wait).

## Exam chapters (2026-12-09)

Kind `exam_chapters` covers the chapters of one exam paper for one class (target = the paper, part = the class id).
* It is made only by `PUT /exams/papers/:paperId/chapters`. `POST /requests` answers `SEND_FROM_EXAMS`.
* Unlike the other kinds, it carries the new text. Accepting it applies the change and marks the request `used` at once; declining it keeps the
  old chapters.

Details: docs/exams.md > Round 11.

## Targets (2026-12-08)

Kind `subject_target`: the targets of one subject of a class (target = its SubjectTarget, part `targets`). A saved line is changed or
taken off only with an accepted request (one save); a new line needs nothing. docs/teaching-progress.md > Targets.
