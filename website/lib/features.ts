// What the software does, in one place: the home page, the feature pages, the sitemap and llms.txt all read this.
// Only what is built is written here (the school-manager docs are the source). Add a line when a feature ships, not before.
import type { ArtName } from "@/components/Art";

export interface Shot {
  src: string;
  alt: string;
  caption: string;
  phone?: boolean;
}

export interface Feature {
  slug: string;
  nav: string;
  /** The page's H1 and the home section's heading. */
  title: string;
  /** Title tag, written the way people search. */
  seoTitle: string;
  /** The direct answer: one or two sentences an answer engine can quote as they are. */
  answer: string;
  art: ArtName;
  shots: Shot[];
  highlights: string[];
  groups: { heading: string; points: string[] }[];
  faqs: { q: string; a: string }[];
}

const shot = (name: string, alt: string, caption: string): Shot => ({ src: `/screens/${name}.webp`, alt, caption });
const phone = (name: string, alt: string, caption: string): Shot => ({ src: `/screens/${name}.webp`, alt, caption, phone: true });

export const FEATURES: Feature[] = [
  {
    slug: "admissions",
    nav: "Students & admissions",
    title: "Admit once, find every student in seconds",
    seoTitle: "Student Management & Admission Software for Schools",
    answer:
      "EduCentrex keeps one record per student with class, parents, documents and history. Admission is a step-by-step form, and an existing register can be uploaded from Excel.",
    art: "admission",
    shots: [
      shot("students", "Students list in EduCentrex showing class, section, parent and admission date", "Every student of the session, searchable by name or admission number"),
      shot("student-detail", "A student's profile with parents, documents and profile completion", "One profile: class, parents, documents, ID card and report card"),
      shot("admission", "The step-by-step Add student form in EduCentrex", "Admission in steps, with fields your school chooses"),
    ],
    highlights: [
      "Step-by-step admission form with automatic admission numbers",
      "Bulk upload from Excel or CSV, with mistakes marked before anything is saved",
      "Parents are linked by mobile number, so siblings share one parent record",
    ],
    groups: [
      { heading: "Admission", points: ["Personal, academic, parent and extra details in steps", "Choose which fields are asked or compulsory, and add your own", "Admission enquiries with follow-up dates, converted to admission", "A warning when the same child is about to be admitted twice"] },
      { heading: "Records", points: ["Document uploads against the student's profile", "Section change, transfer-out and inactive students without losing history", "Promotion of a whole class to the next academic year", "Export the student list to Excel with your own columns"] },
      { heading: "Classes", points: ["Departments, classes, sections, seats and streams for 11th and 12th", "Several boards, mediums and branches in one account", "Past academic years stay readable"] },
    ],
    faqs: [
      { q: "Can we upload our existing student data?", a: "Yes. Upload an Excel or CSV file. Columns are recognised by their headings, cells that need fixing are shown in red, and students already in the school are not added twice." },
      { q: "Can we add our own fields to the admission form?", a: "Yes. A school can add its own fields, decide which are compulsory, and arrange them in the form and in the Excel export." },
    ],
  },
  {
    slug: "attendance",
    nav: "Attendance & leave",
    title: "Know who is in school before the first period ends",
    seoTitle: "School Attendance Management System — Students, Teachers & Staff",
    answer:
      "Class teachers mark attendance on the web or the mobile app, teachers and staff mark their own (also by QR code), and the principal sees which classes are still pending.",
    art: "attendance",
    shots: [
      shot("attendance", "Student attendance page with present, absent, late and leave marks and today's summary", "Today's summary and the classes that have not marked yet"),
      phone("mobile-attendance", "Student attendance on a phone screen", "The same register on a phone"),
    ],
    highlights: ["Present, absent, late and leave", "“Not taken today” list for the principal", "QR attendance and leave approval for teachers and staff"],
    groups: [
      { heading: "Students", points: ["Daily marking by the class teacher", "Day, week and month registers", "Students below 75% are highlighted", "Parents see attendance in the parent app and can request leave"] },
      { heading: "Teachers and staff", points: ["Mark yourself present with one tap or by scanning the school's QR code", "Late arrival shown with the minutes", "Leave requests with approval", "Substitute teacher arrangements for an absent teacher"] },
      { heading: "Safety", points: ["Student pickup register: who took the child home, with a photo", "Login activity for staff accounts"] },
    ],
    faqs: [
      { q: "Can teachers mark attendance from a phone?", a: "Yes, from the EduCentrex staff app for Android or from the website in a phone browser." },
      { q: "Are parents sent a WhatsApp message for absence?", a: "No. Parents see attendance in the parent app. WhatsApp is used for fee reminders, fee receipts and parent sign-in codes." },
    ],
  },
  {
    slug: "fees",
    nav: "Fees & accounts",
    title: "Fees collected, receipts ready, dues in front of you",
    seoTitle: "School Fee Management Software with Receipts and Due Reminders",
    answer:
      "Set each class's fee structure once. EduCentrex works out every student's account, prints receipts, lists dues, adds late fines if you choose and can remind parents on WhatsApp.",
    art: "fees",
    shots: [
      shot("fees", "Class-wise fee structure with admission, yearly and separate fees and instalments", "Fee structure by class, with instalments"),
      shot("fee-students", "Student fees page with total, paid and pending amounts by class", "Total, paid and pending, class by class"),
      shot("daybook", "Day book showing money in, money out and cash in hand", "The day book: what came in and what went out"),
    ],
    highlights: ["Class-wise fee structure with instalments", "Receipts and fee bills as PDF", "Due list, late fine and WhatsApp reminders"],
    groups: [
      { heading: "Fee structure", points: ["Admission, yearly and separate fees", "Different amounts for new and old students", "Monthly, quarterly, half-yearly, once or custom instalments", "Discount for paying the year at once, sibling and staff-child discounts"] },
      { heading: "Collection", points: ["Cash, UPI, cheque and bank transfer entries", "Cheque cleared or bounced, advance payments", "Bus fee per student, optional fees", "Final settlement when a student leaves"] },
      { heading: "Accounts", points: ["Expenses and vendors with vouchers", "Staff salary records and payments", "Day book and summary", "Separate event collections (annual function, picnic) with their own receipts"] },
    ],
    faqs: [
      { q: "Can parents pay fees online through EduCentrex?", a: "Not yet. The school records payments received at the office (cash, UPI, cheque or bank transfer). Parents can see their fees and receipts in the parent app." },
      { q: "Is the fee reminder sent automatically?", a: "Yes, on the days your school chooses before and after a due date. WhatsApp messages are enabled per school on request." },
    ],
  },
  {
    slug: "timetable",
    nav: "Timetable",
    title: "A timetable with no teacher in two places",
    seoTitle: "School Timetable Management Software with Clash Check",
    answer:
      "EduCentrex builds class-wise and teacher-wise timetables from your school timings, can fill the week for you, and refuses to save a teacher or room clash.",
    art: "timetable",
    shots: [shot("timetable", "Class 6 weekly timetable with subjects and teachers for each period", "A class's week: subjects, teachers and lunch break")],
    highlights: ["Auto-fill a class's week", "Teacher and room clashes are blocked", "Daily substitute arrangements"],
    groups: [
      { heading: "Set up", points: ["School start time, periods, assembly, lunch and breaks", "Half-day Saturday, winter timings and separate timings for junior classes", "Subjects, periods per week and teachers for each class"] },
      { heading: "Run", points: ["Class timetable, teacher timetable and exam timetable", "Up to four different weeks", "Free teachers suggested when a teacher is absent", "One school calendar for holidays and special days"] },
    ],
    faqs: [{ q: "Does the software create the timetable automatically?", a: "It fills a class's week from the subjects and teachers you set, without clashes. You can change any period by hand." }],
  },
  {
    slug: "exams",
    nav: "Exams & report cards",
    title: "From date sheet to report card, marks typed only once",
    seoTitle: "School Exam Management & Report Card Software",
    answer:
      "Make the date sheet with rooms and duty, let teachers enter marks, and print report cards, admit cards and ID cards with grades, percentage and rank worked out automatically.",
    art: "exams",
    shots: [
      shot("results", "Class result table with subject marks, total and percentage", "Class result: marks, total and percentage"),
      shot("report-cards", "Printable report card with subjects, marks, grade and rank", "Report card ready to print"),
      shot("id-cards", "Student ID cards generated for a class", "ID cards for a whole class at once"),
    ],
    highlights: ["Exam timetable with clash and holiday check", "Your own grades and pass mark", "Report cards, admit cards, ID cards and certificates"],
    groups: [
      { heading: "Before the exam", points: ["Date sheet by class", "Rooms, roll numbers and invigilation duty", "Chapters of each paper", "Admit cards with photo"] },
      { heading: "After the exam", points: ["Teachers enter marks for their own subjects", "Marks are locked after entry; changes need the admin's approval", "Report cards with grade, rank, attendance and remarks", "Class tests with their own marks"] },
    ],
    faqs: [{ q: "Can a teacher change marks after submitting them?", a: "Once exam marks are saved they are locked. A teacher sends a request, and the change is possible only after the school admin accepts it. Every change is recorded in History." }],
  },
  {
    slug: "transport",
    nav: "Transport",
    title: "See every school bus, and every paper before it expires",
    seoTitle: "School Bus Tracking and Transport Management Software",
    answer:
      "EduCentrex manages vehicles, drivers, routes and stops, warns before insurance, fitness, PUC, permit or licence expire, and shows the bus live on a map while a trip is running.",
    art: "transport",
    shots: [
      shot("tracking", "Live tracking map showing three school vehicles", "Live tracking while a trip is running"),
    ],
    highlights: ["Live bus location from the driver's phone", "Expiry warnings for vehicle papers", "Over-speed alerts to the school"],
    groups: [
      { heading: "Manage", points: ["Vehicles, drivers and attendants", "Routes with stops, timings and monthly fee", "Which student rides which bus and stop", "Insurance, fitness, PUC, permit and licence reminders"] },
      { heading: "Track", points: ["The driver starts and ends the trip in the staff app (Android) or a private web link", "Pause with a reason, and hand a ride to another driver for the day", "Parents see their child's bus only while it is live", "Approximate speed with over-limit alerts"] },
    ],
    faqs: [
      { q: "Do we need GPS devices on the bus?", a: "No. The driver's smartphone shares its location while a trip is running." },
      { q: "Is the bus tracked after school hours?", a: "No. Location is read only during a trip the driver has started, and parents are never shown where a bus is parked when no trip is running." },
    ],
  },
  {
    slug: "parent-app",
    nav: "Parent app",
    title: "Parents stay informed without calling the office",
    seoTitle: "Parent App for Schools — Attendance, Homework, Fees and Bus Tracking",
    answer:
      "The EduCentrex parent app (Android) shows a parent their own child's attendance, homework, timetable, results, fees, leave, school bus and holidays. Sign-in is by mobile number and a WhatsApp code.",
    art: "parent",
    shots: [],
    highlights: ["No password: mobile number and WhatsApp code", "Homework, attendance, results and fee receipts", "Live school bus and holiday calendar"],
    groups: [
      { heading: "What a parent sees", points: ["Daily class work and homework", "Attendance with leave requests", "Timetable, exams, results and report card", "Fees paid and pending, with receipts", "Chat with the class teacher, the reception and the accounts", "School bus route, stop and live position", "ID card, admit card, calendar and notifications"] },
      { heading: "What the school controls", points: ["Turn sections on or off from Permissions", "Only numbers the school has registered can sign in", "A parent sees only their own children"] },
    ],
    faqs: [
      { q: "How does a parent log in?", a: "With the mobile number the school registered for them. A 6-digit code is sent on WhatsApp." },
      { q: "Can parents write to the teacher?", a: "Yes. In the parent app they can chat with their child's class teacher, the reception and the accounts. Both sides can report or block someone who writes badly." },
      { q: "Is there an iPhone app?", a: "Not yet. The parent app is for Android." },
    ],
  },
  {
    slug: "staff-permissions",
    nav: "Staff & permissions",
    title: "Every person sees exactly what their job needs",
    seoTitle: "Teacher & Staff Management with Role-Based Permissions for Schools",
    answer:
      "The school admin ticks what each role — teacher, class teacher, accountant, receptionist, parent or a role you name — is allowed to do, and the server enforces it.",
    art: "team",
    shots: [
      shot("permissions", "Permissions page with checkboxes for the receptionist role", "Tick what each role may see and do"),
      shot("dashboard", "School dashboard with attendance, fees collected and items needing attention", "The principal's dashboard: what needs attention today"),
      shot("calendar", "School calendar with holidays and events", "Holidays and events on one calendar"),
    ],
    highlights: ["Role-wise permissions with your own roles", "History of who changed what", "Chat with staff and parents, and live notifications"],
    groups: [
      { heading: "People", points: ["Teacher and staff profiles with documents", "Login by email invitation", "Joining and experience letters from your templates", "Change requests for locked documents and marks"] },
      { heading: "Day to day", points: ["Class work, homework and photos of the board", "Teacher Daily Report for the principal", "One-to-one chat with staff and parents, and notifications", "History of changes and login activity"] },
    ],
    faqs: [{ q: "Can we create our own staff role?", a: "Yes. The school admin can create a role such as Sports coach and choose its permissions." }],
  },
];

export const featureBySlug = (slug: string) => FEATURES.find((f) => f.slug === slug);

/** Said plainly wherever a school might assume them: not built yet. */
export const NOT_YET = ["Online fee payment by parents", "SMS messages", "Library and hostel modules", "iPhone apps"];
