import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { clock, indiaNow } from "../../../utils/clock";
import { logger } from "../../../utils/logger";
import { staffRoleLabel } from "../../staff/constants";
import { StaffMember } from "../../staff/models/StaffMember";
import { Teacher } from "../../staff/models/Teacher";
import { Tenant } from "../../tenants/models/Tenant";
import { User, type UserRole } from "../../users/models/User";
import { MAX_LOGINS_A_DAY, ONLINE_MINUTES, TRACKED_ROLES, type UsePlatform } from "../constants";
import { LoginDay } from "../models/LoginDay";

/** Login activity (docs/login-activity.md): sign-ins and time of use of the school's teachers and staff, for the administrator. */

export type LoginState = "none" | "pending" | "ready" | "off";

export interface PersonDto {
  /** The login, or the teacher's / staff member's record when there is no login yet. */
  id: string;
  userId: string | null;
  name: string;
  role: string;
  isTeacher: boolean;
  isStaff: boolean;
  login: LoginState;
}

export interface PersonActivityDto extends PersonDto {
  online: boolean;
  /** Ever, not only in the days asked for. */
  lastSeenAt: string | null;
  lastLoginAt: string | null;
  /** In the days asked for. */
  minutes: number;
  days: number;
}

export interface LoginDayDto {
  day: string;
  firstAt: string;
  lastAt: string;
  minutes: number;
  logins: { at: string; platform: UsePlatform }[];
  platforms: UsePlatform[];
}

export interface Range {
  from: string;
  to: string;
}

/** Whose numbers a chart shows: the page's tabs. */
const GROUPS = ["all", "teachers", "staff"] as const;
type Group = (typeof GROUPS)[number];
type ByGroup<T> = Record<Group, T>;
const groupsOf = (person: PersonDto): Group[] => ["all", ...(person.isTeacher ? (["teachers"] as const) : []), ...(person.isStaff ? (["staff"] as const) : [])];
const byGroup = <T>(make: () => T): ByGroup<T> => ({ all: make(), teachers: make(), staff: make() });

/** 24 numbers, midnight first, from the hours kept on days (a Map as written, a plain object as read lean). */
function hoursOf(days: { hours?: Map<string, number> | Record<string, number> }[]): number[] {
  const hours = Array<number>(24).fill(0);
  for (const day of days) {
    const kept = day.hours instanceof Map ? Object.fromEntries(day.hours) : (day.hours ?? {});
    for (const [hour, minutes] of Object.entries(kept)) hours[Number(hour)] += minutes;
  }
  return hours;
}

/** Every day from the first to the last, both included. */
function daysBetween(from: string, to: string): string[] {
  const days: string[] = [];
  for (let at = Date.parse(`${from}T00:00:00Z`); at <= Date.parse(`${to}T00:00:00Z`); at += 86_400_000) days.push(new Date(at).toISOString().slice(0, 10));
  return days;
}

const asId = (id: string | Types.ObjectId) => new Types.ObjectId(String(id));
const iso = (at: Date | null | undefined) => (at ? at.toISOString() : null);

/** The school a tenant belongs to: itself, or for a medium or a branch the main one. A login is one however many sides it opens. */
async function schoolOf(tenantId: string | Types.ObjectId): Promise<Types.ObjectId> {
  const tenant = await Tenant.findById(tenantId).select("parentTenantId").lean();
  return tenant?.parentTenantId ?? asId(tenantId);
}

/** Writes on a person's day; two first writes at once settle on the unique index, so the loser simply tries again. */
async function write(run: () => Promise<unknown>): Promise<void> {
  try {
    await run();
  } catch (error) {
    if ((error as { code?: number }).code !== 11000) throw error;
    await run();
  }
}

/** The teachers and staff who work on this side of the school now, each person once. */
async function peopleOf(tenantId: string): Promise<(PersonDto & { lastLoginAt: Date | null })[]> {
  const side = asId(tenantId);
  const [teachers, staff] = await Promise.all([
    Teacher.find({ tenantId: side, isActive: true }).select("name userId").lean(),
    StaffMember.find({ tenantId: side, status: { $ne: "inactive" } }).select("name userId role roleOther").lean(),
  ]);
  const userIds = [...teachers, ...staff].flatMap((p) => (p.userId ? [p.userId] : []));
  const users = await User.find({ _id: { $in: userIds } }).select("role isActive invitePending lastLoginAt").lean();
  const userOf = new Map(users.map((u) => [u._id.toString(), u]));

  const people = new Map<string, PersonDto & { lastLoginAt: Date | null }>();
  const add = (record: { _id: Types.ObjectId; name: string; userId: Types.ObjectId | null }, role: string, kind: "isTeacher" | "isStaff") => {
    const user = record.userId ? userOf.get(record.userId.toString()) : undefined;
    // The administrator who also teaches is not watched by this page.
    if (user?.role === "school_admin") return;
    const id = (user?._id ?? record._id).toString();
    const known = people.get(id);
    if (known) {
      known[kind] = true;
      return;
    }
    const login: LoginState = !user ? "none" : !user.isActive ? "off" : user.invitePending ? "pending" : "ready";
    people.set(id, { id, userId: user ? id : null, name: record.name, role, isTeacher: kind === "isTeacher", isStaff: kind === "isStaff", login, lastLoginAt: user?.lastLoginAt ?? null });
  };
  // Staff first: who is on both lists is called by their staff role ("Coordinator").
  for (const person of staff) add(person, staffRoleLabel(person.role, person.roleOther), "isStaff");
  for (const person of teachers) add(person, "Teacher", "isTeacher");
  return [...people.values()];
}

interface Totals {
  _id: Types.ObjectId;
  lastAt: Date | null;
  lastLogin: Date | null;
}

export class LoginActivityService {
  /** Called by every sign-in. Never fails it: a teacher gets in even when this could not be written. */
  static async signedIn(user: { _id: { toString(): string }; role: UserRole; tenantId?: unknown }, device: string | undefined): Promise<void> {
    if (!user.tenantId || !TRACKED_ROLES.includes(user.role)) return;
    const platform: UsePlatform = !device || device === "web" ? "web" : "app";
    try {
      const tenantId = await schoolOf(String(user.tenantId));
      const { date, at } = indiaNow();
      const where = { tenantId, userId: asId(user._id.toString()), day: date };
      await write(() =>
        LoginDay.updateOne(
          where,
          { $setOnInsert: { firstAt: at }, $max: { lastAt: at }, $addToSet: { platforms: platform }, $push: { logins: { $each: [{ at, platform }], $slice: -MAX_LOGINS_A_DAY } } },
          { upsert: true }
        )
      );
    } catch (error) {
      logger.warn("Sign-in not noted", { error: error instanceof Error ? error.message : String(error) });
    }
  }

  /** A screen says it is being used now. The minute is counted once, however many tabs and phones say so. */
  static async used(user: { userId: string; role: string; tenantId: string | null }, platform: UsePlatform): Promise<void> {
    if (!user.tenantId || !TRACKED_ROLES.includes(user.role as UserRole)) return;
    const tenantId = await schoolOf(user.tenantId);
    const { date, at, minutes } = indiaNow();
    const where = { tenantId, userId: asId(user.userId), day: date };
    await write(() => LoginDay.updateOne(where, { $setOnInsert: { firstAt: at }, $max: { lastAt: at }, $addToSet: { platforms: platform } }, { upsert: true }));
    const minute = Math.floor(at.getTime() / 60_000);
    await LoginDay.updateOne({ ...where, lastMinute: { $lt: minute } }, { $inc: { minutes: 1, [`hours.${Math.floor(minutes / 60)}`]: 1 }, $set: { lastMinute: minute } });
  }

  static async list(tenantId: string, { from, to }: Range) {
    const [school, people] = await Promise.all([schoolOf(tenantId), peopleOf(tenantId)]);
    const userIds = people.flatMap((p) => (p.userId ? [asId(p.userId)] : []));
    const [totals, kept] = await Promise.all([
      // Ever, not only the days asked for.
      LoginDay.aggregate<Totals>([{ $match: { tenantId: school, userId: { $in: userIds } } }, { $group: { _id: "$userId", lastAt: { $max: "$lastAt" }, lastLogin: { $max: { $max: "$logins.at" } } } }]),
      LoginDay.find({ tenantId: school, userId: { $in: userIds }, day: { $gte: from, $lte: to } })
        .select("userId day minutes hours")
        .lean(),
    ]);
    const daysOf = new Map<string, typeof kept>();
    for (const day of kept) {
      const id = day.userId.toString();
      daysOf.set(id, [...(daysOf.get(id) ?? []), day]);
    }
    const totalOf = new Map(totals.map((t) => [t._id.toString(), t]));
    const onlineSince = clock.now().getTime() - ONLINE_MINUTES * 60_000;

    const rows: PersonActivityDto[] = people.map(({ lastLoginAt, ...person }) => {
      const total = person.userId ? totalOf.get(person.userId) : undefined;
      return {
        ...person,
        online: !!total?.lastAt && total.lastAt.getTime() >= onlineSince,
        lastSeenAt: iso(total?.lastAt),
        // A sign-in from before this was kept is still on the login itself.
        lastLoginAt: iso(total?.lastLogin ?? lastLoginAt),
        minutes: (daysOf.get(person.id) ?? []).reduce((sum, d) => sum + d.minutes, 0),
        days: daysOf.get(person.id)?.length ?? 0,
      };
    });

    // The charts: the minutes by hour of the day, and each day's minutes and people.
    const hourly = byGroup(() => [] as typeof kept);
    const daily = new Map(daysBetween(from, to).map((day) => [day, byGroup(() => ({ minutes: 0, people: 0 }))]));
    for (const person of people) {
      for (const day of daysOf.get(person.id) ?? []) {
        for (const group of groupsOf(person)) {
          hourly[group].push(day);
          const sum = daily.get(day.day)![group];
          sum.minutes += day.minutes;
          sum.people += 1;
        }
      }
    }
    const hours = { all: hoursOf(hourly.all), teachers: hoursOf(hourly.teachers), staff: hoursOf(hourly.staff) };
    const trend = [...daily].map(([day, groups]) => ({ day, ...groups }));
    rows.sort((a, b) => Number(b.online) - Number(a.online) || (b.lastSeenAt ?? "").localeCompare(a.lastSeenAt ?? "") || a.name.localeCompare(b.name));
    const used = rows.filter((r) => r.days > 0).length;
    return { from, to, summary: { total: rows.length, online: rows.filter((r) => r.online).length, used, notUsed: rows.length - used }, people: rows, hours, trend };
  }

  static async person(tenantId: string, userId: string, { from, to }: Range) {
    const [school, people] = await Promise.all([schoolOf(tenantId), peopleOf(tenantId)]);
    const found = people.find((p) => p.userId === userId);
    if (!found) throw ApiError.notFound("That teacher or staff member is not in your school.", "PERSON_NOT_FOUND");
    const { lastLoginAt: _unused, ...person } = found;
    const kept = await LoginDay.find({ tenantId: school, userId: asId(userId), day: { $gte: from, $lte: to } })
      .sort({ day: -1 })
      .lean();
    const days: LoginDayDto[] = kept.map((d) => ({
      day: d.day,
      firstAt: d.firstAt.toISOString(),
      lastAt: d.lastAt.toISOString(),
      minutes: d.minutes,
      logins: d.logins.map((l) => ({ at: l.at.toISOString(), platform: l.platform })),
      platforms: d.platforms,
    }));
    return { person, from, to, days, hours: hoursOf(kept) };
  }
}
