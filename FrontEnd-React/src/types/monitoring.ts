/** The super admin's School health (backend: main/monitoring, docs/school-health.md). */

export type LogKind = "error" | "message" | "payment" | "activity";
export type LogCounts = Record<LogKind, number>;

export type HealthWarning =
  | { code: "noLogin"; days: number | null }
  | { code: "subscriptionDue"; since: string }
  | { code: "newStudentsUnpaid"; students: number; payBy: string; overdue: boolean }
  | { code: "wrongPasswords"; count: number }
  | { code: "suspended" };

/** One session of a school (the same name on every medium is one). `admitted`: came in this session, not promoted. */
export interface SessionCount {
  name: string;
  status: "active" | "closed";
  startDate: string;
  students: number;
  active: number;
  admitted: number;
}

export interface SchoolHealthRow {
  id: string;
  name: string;
  state: "free" | "paid" | "due";
  students: number;
  inactiveStudents: number;
  lastStudentAddedAt: string | null;
  currentSession: SessionCount | null;
  sessions: SessionCount[];
  teachers: number;
  staff: number;
  lastSignIn: string | null;
  /** People who signed in in the last `days` days. */
  activeUsers: number;
  logs: LogCounts;
  warnings: HealthWarning[];
}

export interface SchoolHealthOverview {
  days: number;
  totals: LogCounts & { schools: number; needLook: number; platform: number };
  schools: SchoolHealthRow[];
}

/** Which logs: a school's id or "platform" (about no school), a kind, days from / to ("YYYY-MM-DD"). */
export interface LogFilter {
  schoolId?: string;
  kind?: LogKind;
  from?: string;
  to?: string;
}

export interface SchoolLogRow {
  id: string;
  schoolId: string | null;
  school: string | null;
  kind: LogKind;
  source: string;
  message: string;
  detail: string | null;
  day: string;
  count: number;
  firstAt: string;
  lastAt: string;
}

export interface SchoolLogPage {
  items: SchoolLogRow[];
  total: number;
  hasMore: boolean;
}
