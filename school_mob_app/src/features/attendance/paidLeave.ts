/**
 * The school's paid leave rule (2026-12-23, the owner; the web's pages/attendance/PaidLeave.tsx, backend attendance/services/paidLeave.service.ts): how
 * many days of leave a year are paid for teachers and for staff (a role may have its own number), the most one month pays, extra days for one person,
 * and what a half day costs. Written whole with Save.
 */
import { authedApi, unwrap } from '@/core/network/apiClient';
import { ApiEndpoints } from '@/core/network/endpoints';

export type HalfDayCut = 0 | 0.5 | 1;
export type PaidLeavePerson = 'teacher' | 'staff';

/** The rule as the server sends it; `set` false until the school saves one (all zeros then). */
export interface PaidLeaveRule {
  set: boolean;
  teacherDays: number;
  teacherPerMonth: number | null;
  staffDays: number;
  staffPerMonth: number | null;
  roles: { role: string; days: number; perMonth: number | null }[];
  extras: { personType: PaidLeavePerson; personId: string; name: string; days: number }[];
  halfDayCut: HalfDayCut;
  halfDayUsesLeave: boolean;
}

export type PaidLeaveInput = Omit<PaidLeaveRule, 'set' | 'extras'> & {
  extras: { personType: PaidLeavePerson; personId: string; days: number }[];
};

/** The boxes as typed, so an empty box ("no limit a month") can be told from a 0. A person is `teacher:<id>` or `staff:<id>`. */
export interface Draft {
  teacherDays: string;
  teacherPerMonth: string;
  staffDays: string;
  staffPerMonth: string;
  roles: { role: string; days: string; perMonth: string }[];
  extras: { person: string; days: string }[];
  halfDayCut: HalfDayCut;
  halfDayUsesLeave: boolean;
}

/** The most a year and a month take (backend MAX_PAID_LEAVE_DAYS, MAX_PAID_PER_MONTH). */
export const MAX_YEAR = 100;
export const MAX_MONTH = 31;

export const HALF_DAY_CUTS: { id: string; label: string; cut: HalfDayCut }[] = [
  { id: '0', label: 'No pay cut', cut: 0 },
  { id: '0.5', label: "Half a day's pay", cut: 0.5 },
  { id: '1', label: "A whole day's pay", cut: 1 },
];

const text = (n: number | null) => (n === null ? '' : String(n));

export const draftOf = (rule: PaidLeaveRule): Draft => ({
  teacherDays: text(rule.teacherDays),
  teacherPerMonth: text(rule.teacherPerMonth),
  staffDays: text(rule.staffDays),
  staffPerMonth: text(rule.staffPerMonth),
  roles: rule.roles.map(r => ({ role: r.role, days: text(r.days), perMonth: text(r.perMonth) })),
  extras: rule.extras.map(e => ({ person: `${e.personType}:${e.personId}`, days: text(e.days) })),
  halfDayCut: rule.halfDayCut,
  halfDayUsesLeave: rule.halfDayUsesLeave,
});

/** Whole days only, up to `max`; "" and anything else is not a number. */
export const wholeDays = (value: string, max: number): number | null =>
  /^\d{1,3}$/.test(value.trim()) && Number(value) <= max ? Number(value) : null;

/** What a level gives, in a line: "8 a year, at most 1 a month". */
export const gives = (year: string, month: string) =>
  year === '' ? '–' : `${year} a year${month === '' ? '' : `, at most ${month} a month`}`;

export const BAD_DRAFT = `Write the days as whole numbers (a year up to ${MAX_YEAR}, a month up to ${MAX_MONTH}), and choose a role or a person for each row.`;

/** What Save sends, or null when a box is not a whole number in range or a row has no role or person (the same check as the web page). */
export function inputOf(draft: Draft): PaidLeaveInput | null {
  const month = (v: string) => (v === '' ? null : wholeDays(v, MAX_MONTH));
  const badMonth = (v: string) => v !== '' && month(v) === null;
  const teacherDays = wholeDays(draft.teacherDays, MAX_YEAR);
  const staffDays = wholeDays(draft.staffDays, MAX_YEAR);
  const roles = draft.roles.map(r => ({ role: r.role, days: wholeDays(r.days, MAX_YEAR), perMonth: month(r.perMonth) }));
  const extras = draft.extras.map(e => ({ person: e.person, days: wholeDays(e.days, MAX_YEAR) }));
  if (
    teacherDays === null ||
    staffDays === null ||
    badMonth(draft.teacherPerMonth) ||
    badMonth(draft.staffPerMonth) ||
    draft.roles.some(r => badMonth(r.perMonth)) ||
    roles.some(r => !r.role || r.days === null) ||
    extras.some(e => !e.person || e.days === null)
  ) {
    return null;
  }
  return {
    teacherDays,
    teacherPerMonth: month(draft.teacherPerMonth),
    staffDays,
    staffPerMonth: month(draft.staffPerMonth),
    roles: roles.map(r => ({ role: r.role, days: r.days as number, perMonth: r.perMonth })),
    extras: extras.map(e => {
      const [personType, personId] = e.person.split(':');
      return { personType: personType as PaidLeavePerson, personId, days: e.days as number };
    }),
    halfDayCut: draft.halfDayCut,
    halfDayUsesLeave: draft.halfDayUsesLeave,
  };
}

/** A box's number one step up or down, kept from 0 to `max` (an empty box counts as 0). */
export const stepDays = (value: string, by: number, max: number) => {
  const n = value === '' ? 0 : Number(value);
  return String(Math.min(max, Math.max(0, (Number.isFinite(n) ? n : 0) + by)));
};

export const paidLeaveApi = {
  async get(): Promise<PaidLeaveRule> {
    const res = await authedApi.get(ApiEndpoints.paidLeave);
    return unwrap<PaidLeaveRule>(res.data);
  },
  /** Writes the whole rule; answers it as saved. */
  async save(input: PaidLeaveInput): Promise<PaidLeaveRule> {
    const res = await authedApi.put(ApiEndpoints.paidLeave, input);
    return unwrap<PaidLeaveRule>(res.data);
  },
  /** The school's active teachers and staff, for "Extra for one person". */
  async people(): Promise<{ id: string; label: string }[]> {
    const [teachers, staff] = await Promise.all([
      authedApi.get('/staff/teachers', { params: { status: 'active' } }),
      authedApi.get('/staff/members', { params: { status: 'active' } }),
    ]);
    const t = unwrap<{ items: { id: string; name: string }[] }>(teachers.data).items;
    const s = unwrap<{ items: { id: string; name: string }[] }>(staff.data).items;
    return [
      ...t.map(p => ({ id: `teacher:${p.id}`, label: `${p.name} (Teacher)` })),
      ...s.map(p => ({ id: `staff:${p.id}`, label: `${p.name} (Staff)` })),
    ];
  },
};
