/** The website's menu titles that open a data page in the app. */
import * as accounts from './defs/accounts';
import * as academics from './defs/academics';
import * as attendance from './defs/attendance';
import * as exams from './defs/exams';
import * as inquiries from './defs/inquiries';
import * as logins from './defs/loginActivity';
import * as money from './defs/money';
import * as office from './defs/office';
import * as people from './defs/people';
import * as setup from './defs/setup';
import * as timing from './defs/timing';
import * as transport from './defs/transport';
import type { PageDef } from './types';

export const PAGES: Record<string, PageDef> = {
  Expenses: accounts.expenses,
  Payroll: accounts.payroll,
  'Day book': accounts.dayBook,
  'My salary': accounts.mySalary,
  Teachers: people.teachers,
  Staff: people.staff,
  'Login activity': logins.loginActivity,
  Inquiries: inquiries.inquiries,
  Classes: academics.classes,
  'Academic years': academics.years,
  Promotion: academics.promotion,
  'School timings': timing.timings,
  'Class timetables': timing.timetables,
  'Teacher timetable': timing.teacherTimetables,
  'Teacher Daily Report': timing.dailyReport,
  Syllabus: timing.syllabus,
  'Teacher targets': timing.teacherTargets,
  Exam: exams.exam,
  'Exam timetable': exams.examTimetable,
  'My exams': exams.myExams,
  Result: exams.myResults,
  'Class result': exams.classResult,
  'School results': exams.schoolResults,
  'Class tests': exams.classTests,
  'School class tests': exams.schoolClassTests,
  'Teacher attendance': attendance.teacherAttendance,
  'Staff attendance': attendance.staffAttendance,
  'QR attendance': attendance.qr,
  Leave: attendance.leave,
  'Student leave': attendance.studentLeave,
  Arrangements: attendance.arrangements,
  'Student pickup': attendance.pickup,
  'Fee structure': money.feeStructure,
  'Student fees': money.studentFees,
  Vehicles: transport.vehicles,
  Drivers: transport.drivers,
  Routes: transport.routes,
  'Live tracking': transport.tracking,
  Letters: office.letters,
  'My letters': office.myLetters,
  Documents: office.documents,
  'Document status': office.papers,
  Permissions: setup.permissions,
  Subscription: setup.subscription,
  Settings: setup.settings,
};
