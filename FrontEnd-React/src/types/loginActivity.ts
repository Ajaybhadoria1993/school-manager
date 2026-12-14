/** Login activity (docs/login-activity.md). */
export type LoginState = "none" | "pending" | "ready" | "off";

export interface ActivityPerson {
  /** The login, or the person's record when there is no login yet. */
  id: string;
  userId: string | null;
  name: string;
  role: string;
  isTeacher: boolean;
  isStaff: boolean;
  login: LoginState;
}

export interface ActivityRow extends ActivityPerson {
  online: boolean;
  lastSeenAt: string | null;
  lastLoginAt: string | null;
  /** In the days asked for. */
  minutes: number;
  days: number;
}

/** Whose numbers: the page's tabs. */
export type ActivityGroup = "all" | "teachers" | "staff";

export interface ActivityTrendDay extends Record<ActivityGroup, { minutes: number; people: number }> {
  day: string;
}

export interface LoginActivityList {
  /** Minutes by the hour of the day in India, midnight first. */
  hours: Record<ActivityGroup, number[]>;
  /** Every day from the first to the last chosen. */
  trend: ActivityTrendDay[];
  from: string;
  to: string;
  summary: { total: number; online: number; used: number; notUsed: number };
  people: ActivityRow[];
}

export interface ActivityDay {
  day: string;
  firstAt: string;
  lastAt: string;
  minutes: number;
  logins: { at: string; platform: "web" | "app" }[];
  platforms: ("web" | "app")[];
}

export interface LoginActivityPerson {
  person: ActivityPerson;
  from: string;
  to: string;
  days: ActivityDay[];
  hours: number[];
}
