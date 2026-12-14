import type { UserRole } from "../users/models/User";

/**
 * Login activity (docs/login-activity.md): when each teacher and staff member signed in and how long they used the software. Only the
 * people who work at the school are kept: not the school admin, not parents, not students.
 */
export const TRACKED_ROLES: readonly UserRole[] = ["teacher", "principal", "accountant", "receptionist", "management", "staff"];

export const USE_PLATFORMS = ["web", "app"] as const;
export type UsePlatform = (typeof USE_PLATFORMS)[number];

/** A person is "online" while their screen was heard from in this many minutes (the screens say they are used once a minute). */
export const ONLINE_MINUTES = 3;
/** How long a day is kept. */
export const KEEP_DAYS = 400;
export const MAX_RANGE_DAYS = 366;
/** Sign-ins kept of one person's day (more than this is a machine, not a person). */
export const MAX_LOGINS_A_DAY = 30;
