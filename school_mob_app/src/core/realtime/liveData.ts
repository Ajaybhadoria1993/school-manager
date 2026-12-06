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
  students: ['dashboard', 'students', 'classroom', 'page'],
  staff: ['dashboard', 'timetable', 'staff', 'classroom', 'page'],
  timetable: ['dashboard', 'timetable', 'attendance', 'page'],
  classroom: [
    'dashboard',
    'calendar',
    'attendance',
    'classroom',
    'page',
    'classwork',
  ],
  attendance: [
    'dashboard',
    'attendance',
    'timetable',
    'classroom',
    'leave',
    'page',
  ],
  exams: ['timetable', 'calendar', 'page'],
  fees: ['dashboard', 'page'],
  profile: ['staff', 'page'],
  chat: ['chat'],
};

/** The first parts of the query keys to read again. */
export const staleForAreas = (areas: string[]): string[] => [
  ...new Set(areas.flatMap(area => BY_AREA[area] ?? [])),
];
