/**
 * The leaves the school answers (2026-12-30, the owner: one Leave page with the students', the teachers' and the staff's, and how many wait), the
 * same as the website's /leaves. A request nobody answered is New until its last day has passed; after that it is under Pending, no longer in
 * the numbers, and can still be answered.
 */
import { createElement } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useFeatureOff } from '@/core/features/features';
import { authedApi } from '@/core/network/apiClient';
import { queryKeys } from '@/core/query/keys';
import { useUser } from '@/core/session/sessionStore';
import type { AuthUser } from '@/core/session/types';
import type { Tone } from '@/core/theme/theme';
import { can, canOnSchool } from '@/core/utils/permissions';
import { read } from '@/features/pages/http';
import type { PageRoute } from '@/navigation/routes';
import { queryClient } from '@/core/query/queryClient';
import type { AskSpec } from '@/shared/ui/AskWindow';
import {
  leaveDays,
  leaveSpan,
  STATUS_TONE,
  STATUS_WORD,
  type LeaveStatus,
  type OtherLeave,
  type StaffLeave,
} from './model';
import { LeavePeriods, type LeavePeriodList } from './ui/LeavePeriods';

export type Whose = 'students' | 'teachers' | 'staff';
/** Nobody answered: `new` while the days are not over, `late` after them. */
type Waiting = { new: number; late: number };

/** Whose leave this person sees, in the page's order. */
export function leaveTabs(user: AuthUser): { key: Whose; label: string }[] {
  const people = canOnSchool(user, 'staffleaves.view');
  return [
    ...(can(user, 'leaves.view') || !people
      ? [{ key: 'students' as const, label: 'Students' }]
      : []),
    ...(people
      ? [
          { key: 'teachers' as const, label: 'Teachers' },
          { key: 'staff' as const, label: 'Staff' },
        ]
      : []),
  ];
}

/** How many wait, by the page's tabs ("teachers": the new ones) and its lists ("teachers.late"). `total`: the new ones of all. */
export async function readLeavesWaiting(): Promise<Record<string, number>> {
  const w = await read<Record<Whose, Waiting | null>>(
    '/attendance/leaves/waiting',
  );
  const counts: Record<string, number> = { total: 0 };
  for (const whose of ['students', 'teachers', 'staff'] as const) {
    const of = w[whose];
    if (of) {
      counts[whose] = of.new;
      counts[`${whose}.late`] = of.late;
      counts.total += of.new;
    }
  }
  return counts;
}

/** How many new leaves wait for this person's school: the number on the menu's Leave and on the home's. */
export function useLeavesWaiting(): number {
  const user = useUser();
  const off = useFeatureOff('leave');
  const sees = can(user, 'leaves.view') || canOnSchool(user, 'staffleaves.view');
  const query = useQuery({
    queryKey: queryKeys.leavesWaiting,
    queryFn: readLeavesWaiting,
    enabled: sees && !off,
  });
  return query.data?.total ?? 0;
}

/** On the school's list a request is New until its last day has passed. */
export const requestLook = (
  leave: { status: LeaveStatus; toDate: string },
  today: string,
): { tag: string; tone: Tone } =>
  leave.status === 'pending' && leave.toDate >= today
    ? { tag: 'New', tone: 'sky' }
    : { tag: STATUS_WORD[leave.status], tone: STATUS_TONE[leave.status] };

/** Arrangements on a day: a free teacher for each period of the ones who are away. */
export const arrangementsOn = (date: string): PageRoute => ({
  name: 'Page',
  params: { title: 'Arrangements', date },
});

/** Approve or Decline: the days and why they asked, and the school's own reason, which may stay empty and which they are shown. */
export function askLeaveAnswer(
  leave: Pick<StaffLeave, 'fromDate' | 'toDate' | 'days' | 'reason'> & {
    name: string;
    /** Who else is away, or asks to be, on these days (a teacher's or a staff member's leave). */
    others?: OtherLeave[];
    /** A teacher's leave whose days are not over: their periods on them are shown. */
    periodsOf?: string;
    /** This person makes the arrangements, from this day on: offered once it is approved. */
    arrangeFrom?: string;
  },
  status: 'approved' | 'declined',
  /** Where the answer goes: a child's leave, or a teacher's or staff member's. */
  url: string,
): AskSpec {
  const approve = status === 'approved';
  const word = approve ? 'Approve' : 'Decline';
  const { arrangeFrom, periodsOf } = leave;
  return {
    title: `${word} the leave of ${leave.name}?`,
    note: `${leaveDays(leave)}\n${leave.reason}`,
    view: leave.periodsOf
      ? createElement(LeavePeriods, { leaveId: leave.periodsOf })
      : undefined,
    list: leave.others && {
      title: 'Also on leave',
      empty: 'Nobody else is on leave',
      rows: leave.others.map(o => ({
        id: o.id,
        name: o.name,
        sub: leaveSpan(o),
        tag: STATUS_WORD[o.status],
        tone: STATUS_TONE[o.status],
      })),
    },
    start: { note: '' },
    fields: () => [
      {
        key: 'note',
        label: 'Your reason (optional)',
        kind: 'text',
        max: 300,
        example: approve ? 'Get well soon...' : 'Exams that day...',
      },
    ],
    send: ({ text }) =>
      authedApi.post(url, { status, note: text.note.trim() || null }),
    save: word,
    done: approve ? 'Leave approved.' : 'Leave declined.',
    next:
      approve && arrangeFrom
        ? {
            title: 'Leave approved',
            note: `${leave.name} sees the answer, and the days are Leave in the attendance.`,
            label: 'Arrange periods',
            icon: 'swap',
            // The first day they have periods on, as this window just listed them.
            go: () =>
              arrangementsOn(
                queryClient
                  .getQueryData<LeavePeriodList>(
                    queryKeys.leavePeriods(periodsOf ?? ''),
                  )
                  ?.days.find(d => d.periods.length > 0)?.date ?? arrangeFrom,
              ),
          }
        : undefined,
  };
}
