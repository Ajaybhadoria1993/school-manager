# Letters: joining and experience letters of teachers and staff (2026-11-29)

The owner asked for one tab where the school makes a teacher's or a staff member's **joining letter** and downloads it, where the teacher sees their own joining letter in their
login, and where a person who leaves gets an **experience letter**; it shows who has been given one and who has not; letters go in the school's name, the school keeps its own
**templates in Settings** and only the selected one is used. Admin only for now; reception can be given the permission later.

## The rules

* A **joining letter** is for a person who works at the school (an inactive one: 409 `PERSON_LEFT`). An **experience letter** is only for one who has left: make them inactive
  first (409 `PERSON_STILL_WORKING`). One who works on more than one board or branch must have left them all (2026-12-29): the refusal names where
  they still work, and the list says it in place of Make (`worksIn`).
* A person has **one valid letter of a kind** (409 `LETTER_EXISTS`; a unique index, so a double click makes one). A letter is never edited or deleted: a wrong one is
  **cancelled with a reason**, stays on record marked cancelled, and a new one takes the next number. A person who joins again gets a new letter the same way (cancel the old one).
* Numbers run per kind and session: `JL/2026-2027/0001`, `EL/2026-2027/0001`. The school needs a running academic year (409 `NO_ACADEMIC_YEAR`).
* What the letter said is **kept as it was** (the text, the post, the days, salary, probation, timing, the person's name). The school's header and the principal's name
  (Documents > Principal's name) are read when it is opened, as for a certificate.
* A **staff member who also teaches** is one person on the list (their staff record); a letter asked for their teacher record is theirs.
* While a **year that is over** is open nothing is changed (409 `YEAR_READ_ONLY`).

## Templates (Settings > Letter templates)

* Two ready ones of each kind (`letters/constants.ts` `READY_TEMPLATES`); the first of each is selected until the school chooses. The school can **select** one, **rewrite** any
  (a ready one can go back to its ready wording), **add** up to 10 of its own per kind and **remove** its own (a removed selected one gives way to the first ready one). Names are
  unique per kind. One document per school (`LetterSettings`), saved only if nobody saved in between.
* Words in curly brackets are filled for the person: `{name}` `{post}` `{joining date}` `{employee code}` `{school name}`; joining also `{salary}` `{probation}` `{timing}`;
  experience also `{last working day}`. A template with any other word is refused.
* **A line whose salary, probation, timing or employee code is empty is left out** of the letter (`utils/letters.ts` `fillLetter`). Anything else that is empty stays as `{...}`
  and the server refuses a letter with a gap still in it. So put each optional thing on a line of its own.

## Screens (FrontEnd-React)

* **Letters** (menu; `/letters`, `letters.view`): every teacher and staff member once, tabs All / Teachers / Staff, search, a filter by joining letter or experience letter,
  given / not given (joining not given counts those who work here, experience not given those who left). Per person: joining and experience letter **Given** (day, View) or **Not given** (Make). People who left are marked and listed last. The
  whole list and the selected templates come in one request.
* **Make**: the post and joining day from the person's record (changeable), salary / probation / timing or the last working day, and the filled letter at the right, which can be
  changed for this person ("Fill again from the template" goes back). The button says **Send letter** for a joining letter of a person with a login.
* A letter opens as an A4 page with **Download / Print** (the browser's print window saves a PDF) and, for those who may, **Cancel letter**.
* `/letters?experience=<teacher or staff id>` opens that person's experience letter to make (or to read, once made) if they have left: the Teacher
  page leads here after **Has left** and from a left teacher's **Experience letter** button.
* **My letters** (menu of teachers and staff; `/my-letters`): their own valid letters, to read and download. A joining letter rings their bell (`letter.sent`). A letter made before
  the login was given is there once they sign in. A person without a login: the school downloads and hands it over.

## API (`/api/v1/letters`, backend/src/main/letters)

| Method, path | What | Who |
|---|---|---|
| `GET /` | `{ schoolName, people, templates: { joining, experience } }` | `letters.view` |
| `POST /people/:type/:id` (`teacher`/`staff`) | `{ kind, post, joiningDate, lastDay?, salary?, probation?, timing?, body }`: makes the letter | `letters.manage` |
| `GET /:id` | one letter with the school header and principal name | `letters.view` |
| `POST /:id/cancel` | `{ reason }` | `letters.manage` |
| `GET /me`, `GET /me/:id` | the signed-in person's own valid letters | any signed-in person of the school |
| `GET /templates` | all templates, which is selected, the words each kind may use | `letters.view` |
| `POST /templates` · `PUT /templates/:key` · `PUT /templates/:key/select` · `DELETE /templates/:key` | add, rewrite, select, remove or bring back; each answers with all templates | `letters.manage` |

## Permissions (docs/permissions.md)

`letters.view` and `letters.manage`, both offered to staff kinds and **on nobody's list until the school ticks them** (a letter can hold a salary). The school admin and the
principal always. A person's own letters need no permission.

## Not built

Emailing a letter, a signature or seal picture, other kinds of letter (offer, warning), a register page of cancelled letters (they are kept in the database and open by their
address from the API), the teacher's own acceptance online.
