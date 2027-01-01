/** A screen of a switched off feature, however it was reached (a shortcut, a notification), says so instead of opening. */
import React from 'react';
import { PAGE_FEATURES, useFeatureOff } from '@/core/features/features';
import { ComingSoon } from './ComingSoon';

const SCREEN_FEATURES: Record<string, string[]> = {
  Calendar: ['calendar'],
  ChatThread: ['chat'],
  ChatReports: ['chat'],
  MyLeave: ['leave'],
  Letter: ['letters'],
  MakeLetter: ['letters'],
  CollectFee: ['fees'],
  ClassFees: ['fees'],
  StudentFees: ['fees'],
  Events: ['events'],
  Event: ['events'],
  EventForm: ['events'],
  EventPay: ['events'],
  AddExpense: ['expenses'],
  PaySalary: ['payroll'],
  Requests: ['requests'],
  MyBus: ['transport'],
  AddInquiry: ['inquiries'],
  Pickup: ['studentPickup'],
  Classwork: ['classwork'],
  SyllabusTarget: ['classwork'],
  DiaryWrite: ['classwork'],
  DiaryRead: ['classwork'],
  ClassTimetable: ['timetable'],
  MyPeriods: ['timetable'],
  ExamTimetable: ['exams'],
  ExamMarks: ['exams'],
  Marksheet: ['exams'],
  SubjectResult: ['exams'],
  StudentResult: ['exams'],
  SendToParents: ['exams'],
  ClassTestMarks: ['classTests'],
  AddClassTest: ['classTests'],
  AttendanceDay: ['studentAttendance'],
  QrScan: ['qrAttendance'],
};

export function FeatureScreen({
  name,
  params,
  onBack,
  children,
}: {
  name: string;
  params?: object;
  onBack: () => void;
  children: React.ReactNode;
}) {
  const title = (params as { title?: string } | undefined)?.title;
  const features =
    (name === 'Page' && title ? PAGE_FEATURES[title] : SCREEN_FEATURES[name]) ??
    [];
  if (!useFeatureOff(...features)) {
    return <>{children}</>;
  }
  return <ComingSoon off title={title ?? 'Turned off'} onBack={onBack} />;
}
