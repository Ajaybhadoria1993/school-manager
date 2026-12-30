/** The school's home page in one answer (GET /dashboard/school?from=&to=, 2026-11-09; the days asked and today's hours since 2026-11-10). */

export type AttentionKind =
  | "teachers_absent"
  /** Teachers with a login who made no mark by the end of school (2026-12-28): not counted as absent here. */
  | "teachers_not_marked"
  | "attendance_pending"
  | "fees_late"
  /** Students whose special fees came from last session and wait for this person's OK (2026-12-30). */
  | "fees_confirm"
  | "staff_leave_pending"
  | "leave_pending"
  | "followups_due"
  | "cheques_pending"
  | "salary_pending"
  | "no_class_teacher"
  | "full_sections"
  /** The move to the next year (2026-12-29): a list to approve; the days left (`count`) with no list approved; the students still to be promoted. */
  | "promotion_approval"
  | "promotion_due"
  | "promotion_waiting";

export interface SchoolDashboard {
  /** Today in India, "2026-11-05". */
  date: string;
  /** The session the student numbers are about. */
  academicYear: { id: string; name: string } | null;
  /** How many classes the school has made (with or without students). */
  classes: number;
  students: {
    total: number;
    /** Only the classes that have students, in teaching order. */
    byClass: { classId: string; name: string; enrolled: number }[];
    gender: { male: number; female: number; other: number };
  };
  people: { teachers: number; staff: number };
  attendance: {
    working: boolean;
    holiday: string | null;
    students: { present: number; late: number; half_day: number; absent: number; leave: number; percent: number | null; classesTaken: number; classesTotal: number };
    teachers: { total: number; present: number; late: number; half_day: number; absent: number };
  };
  /** The last six months, oldest first, this month last: "2026-11". */
  admissions: { month: string; count: number }[];
  /** What is waiting for the head, most urgent first; only what has something in it. */
  /** `amount`: the rupees of a money line (late fees, cheques to clear, salary to pay). */
  attention: { kind: AttentionKind; count: number; amount?: number }[];
  upcoming: { title: string; kind: "holiday" | "event" | "exam" | "special"; startDate: string; endDate: string; detail?: string }[];
  /** The days the head picked (today when none), each figure with the same number of days just before it. */
  period: {
    from: string;
    to: string;
    previous: { from: string; to: string };
    /** How many of those days the school runs (a weekday of its timings that is not a holiday), the days still to come too. */
    workingDays: number;
    students: { admitted: number; admittedBefore: number };
    /** Every child's mark of those days: late is there, leave and absent are not. `percent` is null when nothing was marked. */
    attendance: { present: number; late: number; half_day: number; absent: number; leave: number; percent: number | null; before: { absent: number; percent: number | null } };
    teachers: { present: number; late: number; half_day: number; absent: number; percent: number | null; before: { percent: number | null } };
    leaves: { asked: number; askedBefore: number };
    absentClasses: { classId: string; name: string; absent: number; marks: number }[];
  };
  /** Today's school hours ("08:30", "14:20"); none on a holiday or a day without school. */
  day: { working: boolean; holiday: string | null; start: string | null; end: string | null };
}

/** The children's attendance day by day for this week or this month (GET /dashboard/school/trend?period=). */
export interface SchoolTrend {
  /** "days": the days of the dashboard filter. */
  period: "week" | "month" | "days";
  from: string;
  to: string;
  points: { date: string; percent: number | null }[];
  percent: number | null;
  before: number | null;
}

/** The day book's sums of some days (Accounts > Day book). */
export interface MoneyTotals {
  fees: number;
  refunds: number;
  expenses: number;
  salary: number;
  /** Events and functions (2026-12-07): their money, apart from the fees; part of `in`. */
  events?: number;
  in: number;
  out: number;
  net: number;
}

/**
 * The money and the inquiries of the days picked, on the school's home page (GET /dashboard/school/office?from=&to=, 2026-12-07). Each part is
 * the same sum as its own page; a part this person may not open is null.
 */
export interface SchoolOffice {
  from: string;
  to: string;
  previous: { from: string; to: string };
  money: { totals: MoneyTotals; before: MoneyTotals; spentOn: { head: string; amount: number }[] } | null;
  inquiries: { asked: number; askedBefore: number; admitted: number; admittedBefore: number } | null;
}

/** Where a teacher or a staff member is today; "not_in": a working day with no mark yet. */
export type PersonToday = "present" | "late" | "half_day" | "absent" | "leave" | "not_in";

export interface PeopleToday {
  total: number;
  counts: Record<PersonToday, number>;
  people: { id: string; name: string; post: string | null; status: PersonToday; time: string | null; lateBy: number | null }[];
}

/**
 * The front desk's day (GET /dashboard/reception, 2026-12-07): the children, the teachers and staff, the follow-up calls and the fees of today.
 * A part this person may not open is null.
 */
export interface ReceptionDashboard {
  date: string;
  day: { working: boolean; holiday: string | null; start: string | null; end: string | null };
  students: {
    total: number;
    classes: number;
    taken: number;
    counts: { present: number; late: number; half_day: number; absent: number; leave: number };
    notTaken: string[];
    absent: { id: string; name: string; admissionNumber: string; className: string; reason: string | null; parent: { name: string; relation: string; mobile: string | null } | null }[];
  } | null;
  teachers: PeopleToday | null;
  staff: PeopleToday | null;
  inquiries: {
    today: number;
    followUpsDue: number;
    followUps: { id: string; number: string; parentName: string; childName: string; className: string | null; mobile: string; nextFollowUp: string }[];
  } | null;
  fees: { collected: number; receipts: number } | null;
  upcoming: SchoolDashboard["upcoming"] | null;
}
