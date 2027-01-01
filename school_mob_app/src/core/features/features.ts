/**
 * The super admin's switches of the school (docs/feature-switches.md): what is off is greyed and cannot be pressed. The server refuses it
 * too, so this only keeps the screens honest.
 */
import { useSession } from '@/core/session/sessionStore';

export const FEATURE_OFF_WORDS = 'Turned off for your school.';

const NONE: string[] = [];

/** The features behind a page of the menu, by the page's title; a title not listed is always on. */
export const PAGE_FEATURES: Record<string, string[]> = {
  'Class attendance': ['studentAttendance'],
  'Student attendance': ['studentAttendance'],
  'Teacher attendance': ['teacherAttendance'],
  'Staff attendance': ['staffAttendance'],
  'QR attendance': ['qrAttendance'],
  'CW & Homework': ['classwork'],
  'Syllabus & Target': ['classwork'],
  'My exams': ['exams'],
  Result: ['exams'],
  'Class result': ['exams'],
  Exam: ['exams'],
  'School results': ['exams'],
  'Exam timetable': ['exams'],
  'Class tests': ['classTests'],
  'School class tests': ['classTests'],
  'Login activity': ['loginActivity'],
  Inquiries: ['inquiries'],
  Requests: ['requests'],
  'School timings': ['timetable'],
  'Class timetables': ['timetable'],
  'Teacher timetable': ['timetable'],
  'Teacher Daily Report': ['teacherReport'],
  Syllabus: ['teacherReport'],
  'Teacher targets': ['teacherReport'],
  Leave: ['leave'],
  'Student leave': ['leave'],
  Arrangements: ['leave'],
  'My leave': ['leave'],
  'Student pickup': ['studentPickup'],
  'Fee structure': ['fees'],
  'Student fees': ['fees'],
  Expenses: ['expenses'],
  Payroll: ['payroll'],
  'My salary': ['payroll'],
  'Day book': ['dayBook'],
  'Events & functions': ['events'],
  Vehicles: ['transport'],
  Drivers: ['transport'],
  Routes: ['transport'],
  'Live tracking': ['transport', 'busTracking'],
  'My bus': ['transport'],
  Letters: ['letters'],
  'My letters': ['letters'],
  Documents: ['documents'],
  'Document status': ['documents'],
  Promotion: ['promotion'],
  Calendar: ['calendar'],
};

export const useFeaturesOff = (): string[] =>
  useSession(s => s.tenant?.disabledFeatures) ?? NONE;

export const useFeatureOff = (...features: string[]): boolean => {
  const off = useFeaturesOff();
  return features.some(f => off.includes(f));
};

export const pageOff = (title: string, off: string[]): boolean =>
  !!PAGE_FEATURES[title]?.some(f => off.includes(f));

/** For what happens outside a component (opening a page). */
export const isPageOff = (title: string): boolean =>
  pageOff(title, useSession.getState().tenant?.disabledFeatures ?? NONE);
