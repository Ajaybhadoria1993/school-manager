# Printed lists

Every list a school prints has one look (2027-01-02, the owner: "Print aur PDF, sab ek jaise design mein"): the school's name, the title, the day, one table
with the columns' names on every page, a bold total, and "Page 2 of 5" at the foot. Two buttons everywhere: **Print** and **Download PDF**. Website only:
the apps have no printing.

| List | Where | What is on it |
| --- | --- | --- |
| Students with fees due | Fees > Student fees | The students of what is chosen (class, filter, search), all pages of them, class by class with the parent's mobile. With nothing chosen (classes as cards) it is the students whose fees are due. |
| Fees by class | Accounts > Money overview | Each class and the total. |
| Special fees | Fees > Special fees | Given in this session, kept from the last one, and not decided yet. Not the ones that were stopped. |
| Attendance register | Attendance > Student (more than one day, a class chosen), Teacher, Staff | Up to 31 days: a column for each day, on a paper lying on its side; longer: the counts only. One day of teachers or staff: came at, left at, reason. |
| Class result | Result > a class; a class teacher's My class | The whole class, whatever name is searched. Ab, NT and – are explained under it. |
| Arrangement of periods | Timetable > Arrangements | Every teacher away and who takes each period. A teacher who has only not checked in yet is on it once somebody was put in their place. |
| Salary of a month | Accounts > Payroll | The people of the filter: salary, paid, left, paid on. |
| Students on a route | Transport > Routes > the students of a route | Stop by stop in the order of the route, with the parent's mobile, the driver and the attendant. |
| Seating plan | Exam > Rooms | First page: rooms, classes, roll numbers, teachers on duty. Then one page for each room with its children by name. |

## How it is made

- `components/print/PrintButtons.tsx`: the two buttons. `make` gives the list as `ListSheet` (`types/print.ts`) when one is pressed.
- `utils/sheets/*.ts`: what is on each list. A new printed list is one more function there and `<PrintButtons make={...} />` on its page.
- `components/print/ListPrinter.tsx`: draws the list once out of sight, cuts it into A4 pages by the heights the browser gave (`utils/sheetPages.ts`), and gives
  the same pages to the printer or the PDF. Too many columns: the letters get smaller, in two steps.
- The PDF is made in the browser, a picture of each page (so Hindi names and ₹ come right); nothing is sent anywhere.
- Server: `GET /fees/students?all=1` gives the whole list without pages, with the same permission as the page; `GET /transport/routes/:id/riders` has `parent`
  (name and mobile; `transport.manage` only, as before).
