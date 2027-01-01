export const queryKeys = {
  notifications: ['notifications'] as const,
  myDay: ['attendance', 'mine'] as const,
  periods: (date: string) => ['timetable', 'my-day', date] as const,
  examPartsToday: (date: string) => ['exams', 'today', date] as const,
  calendar: (from: string, to: string) => ['calendar', from, to] as const,
  dashboard: (date: string) => ['dashboard', date] as const,
  myTeacher: ['staff', 'me'] as const,
  studentCounts: ['students', 'counts'] as const,
  studentTags: ['students', 'tags'] as const,
  studentClasses: ['students', 'classes'] as const,
  studentList: (tab: string, search: string, classId: string | null, mark: string | null) =>
    ['students', 'list', tab, search, classId, mark] as const,
  studentsDay: (date: string, classId: string | null, search: string) =>
    ['attendance', 'students-day', date, classId, search] as const,
  chatPeople: ['chat', 'people'] as const,
  chatThread: (id: string) => ['chat', 'thread', id] as const,
  myLeaves: ['leave', 'mine'] as const,
  leavePeriods: (id: string) => ['leave', 'periods', id] as const,
  leavesWaiting: ['attendance', 'leaves-waiting'] as const,
  myClass: (unit: string) => ['classroom', 'my-class', unit] as const,
  feedbackInbox: ['classroom', 'feedback', 'inbox'] as const,
  feedback: (studentId: string) => ['classroom', 'feedback', studentId] as const,
  classDay: (unit: string, date: string, canMark: boolean) =>
    ['attendance', 'class-day', unit, date, canMark] as const,
  register: (unit: string, from: string, to: string, teacher: boolean) =>
    ['attendance', 'register', unit, from, to, teacher] as const,
  student: (id: string) => ['students', 'one', id] as const,
  yearSummary: (kind: string, id: string) =>
    ['attendance', 'year', kind, id] as const,
  studentProfile: (id: string) => ['students', 'profile', id] as const,
  studentPhotos: (id: string) => ['students', 'photos', id] as const,
};
