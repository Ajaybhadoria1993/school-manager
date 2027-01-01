/**
 * Which reads a changed module of the API makes stale (the first part of the
 * address that was saved to). A new page's key goes in here. Whom one may write to in Chat follows the class teacher, the child's class and
 * a closed login, so the staff, the students and the school year reach it too.
 */
const BY_AREA: Record<string, string[]> = {
  academics: [
    'dashboard',
    'timetable',
    'calendar',
    'students',
    'feedback',
    'pickup',
    'classroom',
    'page',
    'home',
    'myclass',
    'classtests',
    'exams',
    'inquiries',
    'chat',
    'chatstudents',
  ],
  students: [
    'dashboard',
    'students',
    'feedback',
    'pickup',
    'classroom',
    'page',
    'events',
    'requests',
    'home',
    'myclass',
    'inquiries',
    'chat',
    'chatstudents',
  ],
  staff: [
    'dashboard',
    'timetable',
    'staff',
    'classroom',
    'page',
    'requests',
    'home',
    'myclass',
    'office',
    'chat',
    'chatstudents',
  ],
  timetable: [
    'dashboard',
    'timetable',
    'attendance',
    'page',
    'home',
    'myclass',
  ],
  classroom: [
    'dashboard',
    'calendar',
    'attendance',
    'classroom',
    'page',
    'classwork',
    'syllabus',
    'targets',
    'requests',
    'home',
    'myclass',
    'classtests',
  ],
  attendance: [
    'dashboard',
    'attendance',
    'timetable',
    'classroom',
    'leave',
    'page',
    'home',
    'myclass',
  ],
  exams: [
    'timetable',
    'calendar',
    'page',
    'targets',
    'requests',
    'exams',
    'classtests',
  ],
  fees: ['dashboard', 'page', 'events'],
  expenses: [
    'dashboard',
    'page',
    'expenses',
  ],
  payroll: ['dashboard', 'page'],
  inquiries: [
    'dashboard',
    'page',
    'requests',
    'inquiries',
  ],
  // Events and functions (2026-12-07): the list, one event, the day book and the calendar.
  'school-events': ['events', 'dashboard', 'page', 'calendar'],
  profile: [
    'staff',
    'page',
    'requests',
    'home',
    'office',
  ],
  // Change requests (docs/requests.md): asked, answered or used.
  requests: ['requests'],
  chat: ['chat'],
  parent: [
    'attendance',
    'classroom',
    'leave',
    'dashboard',
    'page',
    // A parent gave a paper of their child from the parent app (2026-12-27): a student's documents are read again.
    'office',
  ],
  'student-pickup': [
    'attendance',
    'pickup',
    'myclass',
    'page',
  ],
  subjects: [
    'timetable',
    'classroom',
    'classwork',
    'classtests',
    'exams',
    'page',
  ],
  transport: [
    'personbus',
    'my-trip',
    'page',
  ],
  documents: [
    'office',
    'students',
    'page',
  ],
  letters: [
    'letters',
    'office',
    'page',
  ],
  accounts: [
    'expenses',
    'dashboard',
    'page',
  ],
  permissions: [
    'staff',
    'home',
    'dashboard',
    'page',
  ],
  plans: [
    'page',
  ],
  subscription: [
    'page',
  ],
  whatsapp: [
    'page',
  ],
  'role-change': [
    'staff',
    'page',
  ],
  onboarding: [
    'home',
    'dashboard',
    'page',
  ],
  tenants: [
    'staff',
    'home',
    'dashboard',
    'page',
  ],
};

/** The first parts of the query keys to read again. */
/** Every save of the school is a new line of the History screen (docs/history.md): read again only while it is open. */
export const staleForAreas = (areas: string[]): string[] => {
  const keys = areas.flatMap(area => BY_AREA[area] ?? []);
  // Any module but chat (a message between two people is not kept in the history).
  const kept = areas.some(area => area !== 'chat');
  return [...new Set(kept ? [...keys, 'history'] : keys)];
};
