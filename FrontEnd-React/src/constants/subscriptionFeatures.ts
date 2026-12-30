/** What the subscription covers, for the Subscription page: only what is built. One price covers all of it. */
export const SUBSCRIPTION_FEATURES: { title: string; detail: string }[] = [
  { title: "Students & admissions", detail: "Admission, bulk upload, documents, transfer and promotion" },
  { title: "Classes & sections", detail: "Departments, classes, sections, seats and streams" },
  { title: "Teachers & staff", detail: "Profiles, logins, permissions and documents" },
  { title: "Timetable", detail: "School timings, class timetables and arrangements" },
  { title: "Attendance", detail: "Students, teachers and staff, QR code and leave" },
  { title: "Class work & homework", detail: "Daily diary, syllabus and the teacher's daily report" },
  { title: "Exams & results", detail: "Exam time table, rooms, duty, marks and results" },
  { title: "Fees", detail: "Fee structure, student accounts and collection" },
  { title: "Transport", detail: "Vehicles, drivers, routes and live tracking" },
  { title: "Letters & ID cards", detail: "ID cards, report cards, joining and experience letters" },
  { title: "Calendar, alerts & chat", detail: "Holidays and events, notifications and messages" },
  { title: "Boards & branches", detail: "Several boards, mediums and branches in one account" },
];

/** What the Basic plan leaves out; the add-on switches all of it on. The server turns the same four features off (`BASIC_OFF_FEATURES`). */
export const BASIC_NOT_INCLUDED: { title: string; detail: string }[] = [
  { title: "Photo upload", detail: "Photos of students, staff and in the gallery" },
  { title: "Document upload", detail: "Documents of students and staff" },
  { title: "WhatsApp messages", detail: "Fee reminders, receipts, parent OTP and staff reports" },
  { title: "Bus tracking map", detail: "Live bus location on the map for parents and staff" },
]
