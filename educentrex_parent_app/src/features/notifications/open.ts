/** Which page a notification is about. */
import type { RootStackParamList, TabKey } from '@/navigation/routes';

type Page =
  | 'Fees'
  | 'Leave'
  | 'Calendar'
  | 'Timetable'
  | 'ChildDocuments'
  | 'Pickup';

export function targetOf(
  kind: string,
): { tab: TabKey } | { page: Page & keyof RootStackParamList } | null {
  const area = kind.split('.')[0];
  if (area === 'attendance') {
    return { tab: 'attendance' };
  }
  if (area === 'diary') {
    return { tab: 'diary' };
  }
  if (area === 'exam' || area === 'test' || area === 'marks') {
    return { tab: 'exams' };
  }
  if (area === 'fees') {
    return { page: 'Fees' };
  }
  if (area === 'leave') {
    return { page: 'Leave' };
  }
  if (area === 'calendar') {
    return { page: 'Calendar' };
  }
  if (area === 'timetable') {
    return { page: 'Timetable' };
  }
  // The child was handed over at the school gate (2026-12-27).
  if (area === 'pickup') {
    return { page: 'Pickup' };
  }
  // The school gave, changed or took away a paper of the child (2026-12-27).
  if (kind === 'student.document') {
    return { page: 'ChildDocuments' };
  }
  return null;
}
