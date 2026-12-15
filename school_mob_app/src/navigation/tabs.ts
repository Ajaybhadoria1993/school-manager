/** The bottom bar of each kind of person, as drawn in Figma. */
import type { AuthUser } from '@/core/session/types';
import {
  can,
  canOnSchool,
  isDriver,
  type AppKind,
} from '@/core/utils/permissions';
import type { BarItem } from '@/shared/ui/BottomBar';

export type TabKey =
  | 'home'
  | 'students'
  | 'attendance'
  | 'myclass'
  | 'timetable'
  | 'leave'
  | 'calendar'
  | 'chat'
  | 'more';

const HOME: BarItem<TabKey> = { key: 'home', label: 'Home', icon: 'home' };
const CHAT: BarItem<TabKey> = { key: 'chat', label: 'Chat', icon: 'chat' };
const MORE: BarItem<TabKey> = { key: 'more', label: 'More', icon: 'grid' };

export function tabsFor(kind: AppKind, user: AuthUser): BarItem<TabKey>[] {
  const middle: (BarItem<TabKey> | false)[] =
    kind === 'staff' && isDriver(user)
      ? [can(user, 'calendar.view') && { key: 'calendar', label: 'Calendar', icon: 'cal' }]
      : kind === 'admin'
      ? [
          canOnSchool(user, 'students.view') && {
            key: 'students',
            label: 'Students',
            icon: 'users',
          },
          canOnSchool(user, 'attendance.view') && {
            key: 'attendance',
            label: 'Attendance',
            icon: 'usercheck',
          },
          CHAT,
        ]
      : kind === 'teacher'
      ? [
          { key: 'myclass', label: 'My class', icon: 'users' },
          can(user, 'timetable.view', 'timetable.edit') && {
            key: 'timetable',
            label: 'My periods',
            icon: 'clock',
          },
          CHAT,
        ]
      : [
          { key: 'leave', label: 'Leave', icon: 'file' },
          CHAT,
          can(user, 'calendar.view') && {
            key: 'calendar',
            label: 'Calendar',
            icon: 'cal',
          },
        ];
  return [HOME, ...middle.filter((t): t is BarItem<TabKey> => !!t), MORE];
}
