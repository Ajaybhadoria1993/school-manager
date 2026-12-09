/**
 * Which reads a changed module of the API makes stale (the first part of the
 * address that was saved to). A new page's key goes in here.
 */
const BY_AREA: Record<string, string[]> = {
  academics: [
    'dashboard',
    'timetable',
    'calendar',
    'students',
    'classroom',
    'page',
  ],
  students: [
    'dashboard',
    'students',
    'classroom',
    'page',
    'events',
    'requests',
  ],
  staff: ['dashboard', 'timetable', 'staff', 'classroom', 'page', 'requests'],
  timetable: ['dashboard', 'timetable', 'attendance', 'page'],
  classroom: [
    'dashboard',
    'calendar',
    'attendance',
    'classroom',
    'page',
    'classwork',
    'targets',
    'requests',
  ],
  attendance: [
    'dashboard',
    'attendance',
    'timetable',
    'classroom',
    'leave',
    'page',
  ],
  exams: ['timetable', 'calendar', 'page', 'targets', 'requests'],
  fees: ['dashboard', 'page', 'events'],
  expenses: ['dashboard', 'page'],
  payroll: ['dashboard', 'page'],
  inquiries: ['dashboard', 'page', 'requests'],
  // Events and functions (2026-12-07): the list, one event, the day book and the calendar.
  'school-events': ['events', 'dashboard', 'page', 'calendar'],
  profile: ['staff', 'page', 'requests'],
  // Change requests (docs/requests.md): asked, answered or used.
  requests: ['requests'],
  chat: ['chat'],
};

/** The first parts of the query keys to read again. */
/** Every save of the school is a new line of the History screen (docs/history.md): read again only while it is open. */
export const staleForAreas = (areas: string[]): string[] => {
  const keys = areas.flatMap(area => BY_AREA[area] ?? []);
  // Any module but chat (a message between two people is not kept in the history).
  const kept = areas.some(area => area !== 'chat');
  return [...new Set(kept ? [...keys, 'history'] : keys)];
};
