/**
 * What a notification opens when it is pressed (the bell's list, or on the phone itself): the app's page of its website link, on the day, the
 * class or the tab it is about (docs/notifications.md > What a press opens).
 */
import type { AuthUser } from '@/core/session/types';
import { todayInIndia } from '@/core/utils/dates';
import { can, canOnSchool, FULL_ACCESS_ROLES } from '@/core/utils/permissions';
import { leavePageOf, seesPage } from '@/features/more/menu';
import { routeOf, type PageRoute, type PageStart } from '@/navigation/routes';

/** The parts of a notification that say where it leads. */
export interface Lead {
  kind?: string;
  link?: string | null;
  title?: string;
  body?: string | null;
  /** When it came (ISO). */
  createdAt?: string;
}

/** The website's pages that need nothing more than the page itself, by the app's name of each. */
const PAGE_OF: Record<string, string> = {
  '/my-leave': 'My leave',
  '/my-letters': 'My letters',
  '/my-salary': 'My salary',
  '/my-documents': 'My documents',
  '/my-results': 'Result',
  '/requests': 'Requests',
  '/attendance/qr': 'QR attendance',
  '/school/timings': 'School timings',
  '/school/timetable': 'Class timetables',
  '/school/timetable/subjects': 'Class timetables',
  '/school/promotion': 'Promotion',
  '/school/academic-years': 'Academic years',
  '/school/students': 'Students',
  '/school/students/inactive': 'Students',
  '/school/exams': 'Exam',
  '/school-class': 'Classes',
  '/teachers': 'Teachers',
  '/staff': 'Staff',
  '/documents': 'Documents',
  '/permissions': 'Permissions',
  '/accounts/payroll': 'Payroll',
  '/fees/students': 'Student fees',
  '/fees/structure': 'Fee structure',
  '/transport/tracking': 'Live tracking',
  '/transport/vehicles': 'Vehicles',
};

const HOME: PageRoute = { name: 'Main', params: { tab: 'home' } };

/** The page of a notification for this person; null when it has none they may open (it is then only read). */
export function targetOf(lead: Lead, user: AuthUser): PageRoute | null {
  const kind = lead.kind ?? '';
  const [path, query = ''] = (lead.link ?? '').split('?');
  const asked = (key: string) =>
    new RegExp(`(?:^|&)${key}=([^&]+)`).exec(query)?.[1];
  const id = /[a-f\d]{24}/i.exec(path)?.[0];
  const teaches = user.role === 'teacher';

  // The day it is about: the one its link names, else the day it came. A register or a diary has no days to come.
  const today = todayInIndia();
  const date =
    asked('date') ??
    (lead.createdAt ? todayInIndia(new Date(lead.createdAt)) : today);
  const past = date > today ? today : date;

  /** A page this person has in their menu. */
  const page = (title: string, start?: PageStart): PageRoute | null =>
    seesPage(user, title) ? routeOf(title, start) : null;
  /** The same, on something more than a tab or a day. */
  const within = (title: string, route: PageRoute): PageRoute | null =>
    seesPage(user, title) ? route : null;

  const diary = (view?: 'class') =>
    within('CW & Homework', {
      name: 'Classwork',
      params: view ? { date: past, view } : { date: past },
    });
  /** My periods on that day; the home of anyone who has none. */
  const periods: PageRoute =
    teaches && can(user, 'timetable.view', 'timetable.edit')
      ? { name: 'MyPeriods', params: { date } }
      : HOME;
  /** A child's feedback; its words end with their name ("Asha Verma wrote feedback about Aarav Singh"). */
  const feedback = (studentId: string): PageRoute => ({
    name: 'StudentFeedback',
    params: {
      studentId,
      name: / about (.+)$/.exec(lead.title ?? '')?.[1] ?? 'Feedback',
    },
  });

  // A class's work: the website's page of the class, whose tabs are pages of their own here.
  if (path.startsWith('/class-work/') && id) {
    const unit = { classId: id, sectionId: asked('section') ?? null };
    const myClass = (view: 'students' | 'attendance' | 'timetable') =>
      within('My class', { name: 'MyClass', params: { view, ...unit } });
    switch (asked('tab')) {
      case 'attendance':
        return teaches
          ? myClass('attendance')
          : within('Student attendance', {
              name: 'AttendanceDay',
              params: { date: past, ...unit },
            });
      case 'diary':
        if (!teaches) {
          return page('Teacher Daily Report', { date: past });
        }
        return kind === 'syllabus.behind'
          ? page('Syllabus & Target')
          : diary(kind === 'diary.saved' ? 'class' : undefined);
      case 'tests':
        return page(teaches ? 'Class tests' : 'School class tests');
      case 'exams':
        return kind === 'exam.marks'
          ? // A class teacher hears of the marks another teacher gave their class.
            teaches
            ? page('Class result') ?? page('Result')
            : page('School results')
          : page(teaches ? 'My exams' : 'Exam');
      default:
        break;
    }
    if (!teaches) {
      return page('Classes');
    }
    if (kind === 'student.feedback') {
      const child = asked('student');
      return within('Feedback', child ? feedback(child) : { name: 'Feedback' });
    }
    if (kind === 'timetable.special_day') {
      return periods;
    }
    if (kind === 'timetable.published') {
      return user.holdsClass ? myClass('timetable') : periods;
    }
    return myClass('students');
  }

  if (path === '/dashboard') {
    if (kind.startsWith('exam.')) {
      return page(teaches ? 'My exams' : 'Exam') ?? HOME;
    }
    if (kind === 'teacher.attendance') {
      return {
        name: 'AttendanceSummary',
        params: { kind: 'me', id: '', name: 'My attendance' },
      };
    }
    if (kind === 'class.assigned') {
      return page('My class') ?? HOME;
    }
    return kind.startsWith('timetable.') || kind === 'subject.assigned'
      ? periods
      : HOME;
  }

  switch (path) {
    case '/class-diary':
      return diary();
    case '/class-timetable':
      return within('My class', { name: 'MyClass', params: { view: 'teachers' } });
    // One from before the Leave page led to its tab of Leave & arrangements.
    case '/leaves':
    case '/school/arrangements':
      return page(leavePageOf(user), {
        tab: path === '/leaves' ? asked('tab') : 'teachers',
      });
    case '/attendance/students':
      return within('Student attendance', {
        name: 'AttendanceDay',
        params: {
          date: past,
          classId: asked('class'),
          sectionId: asked('section') ?? null,
        },
      });
    case '/attendance/teachers':
      return page('Teacher attendance', { date: past });
    case '/attendance/staff':
      return page('Staff attendance', { date: past });
    case '/student-pickup':
      return page('Student pickup', { tab: 'register', date: past });
    case '/my-exams':
      return page('My exams', asked('tab') === 'mine' ? { tab: 'papers' } : {});
    case '/calendar':
      return can(user, 'calendar.view') ? { name: 'Calendar' } : null;
    // A report from chat: only whoever runs the school reads them.
    case '/chat':
      return FULL_ACCESS_ROLES.includes(user.role)
        ? { name: 'ChatReports' }
        : null;
    case '/settings':
      return routeOf('Settings');
    // Only the website has it: the page says so.
    case '/fees/confirm':
      return routeOf('Special fees');
    default:
      break;
  }

  if (id && path.startsWith('/class-tests/')) {
    return { name: 'ClassTestMarks', params: { id, title: 'Class test' } };
  }
  if (id && path.startsWith('/school/exams/')) {
    return /timetable|paper/.test(kind)
      ? within('Exam', {
          name: 'ExamTimetable',
          params: { id, title: 'Exam time table' },
        })
      : page('Exam');
  }
  if (id && path.startsWith('/school/students/')) {
    return kind === 'student.feedback' && seesPage(user, 'Feedback Inbox')
      ? feedback(id)
      : within('Students', { name: 'Student', params: { id } });
  }
  if (id && path.startsWith('/fees/students/')) {
    // Its body starts with the child's name ("Aarav Singh · ₹2,000").
    return within('Student fees', {
      name: 'StudentFees',
      params: { studentId: id, name: lead.body?.split(' · ')[0] || 'Fees' },
    });
  }
  if (path === '/school/results') {
    // A class teacher published their class: whoever sends the results opens it to send, anyone else the school's results.
    const examId = asked('exam');
    const classId = asked('class');
    return examId && classId && canOnSchool(user, 'exams.release')
      ? within('School results', {
          name: 'SendToParents',
          params: {
            examId,
            classId,
            sectionId: asked('section') ?? null,
            label:
              /^Results of (.+) are published: /.exec(lead.title ?? '')?.[1] ??
              'Results',
          },
        })
      : page('School results');
  }
  if (path === '/documents' && asked('kind') === 'report-cards') {
    return page('School results');
  }
  if (path.startsWith('/school-class') || path === '') {
    // Who teaches a class changed; before 2026-12-30 it had no link.
    return kind === 'subject.assigned'
      ? page('Class timetables') ?? page('Classes')
      : path || kind === 'class.assigned'
      ? page('Classes')
      : null;
  }
  const title = PAGE_OF[path] ?? PAGE_OF[path.replace(/\/[^/]+$/, '')];
  return title ? page(title) : null;
}
