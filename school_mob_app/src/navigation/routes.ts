import { useNavigation, type NavigationProp } from '@react-navigation/native';
import type { DiaryItem } from '@/features/classwork/model';
import type { SheetRef } from '@/features/exams/model';
import { PAGES } from '@/features/pages/registry';
import type { DiaryReading } from '@/features/pages/types';

export type RootRoutes = {
  Login: undefined;
  ForgotPassword: { email?: string } | undefined;
  Main: undefined;
  Notifications: undefined;
  Calendar: undefined;
  Students: undefined;
  ChatThread: { userId: string; name: string };
  MyLeave: undefined;
  /** One of my letters (features/office). */
  Letter: { id: string };
  MyDocuments: undefined;
  /** The joining documents of a teacher or staff member, opened by the school. */
  PersonDocuments: { base: string; name: string };
  MyClass: { view?: 'students' | 'attendance' } | undefined;
  Student: { id: string };
  /** Add student: the form in steps (features/students/admit). */
  AdmitStudent: undefined;
  /** Add teacher: the form in steps (features/teachers/add). */
  AddTeacher: undefined;
  /** A page that shows the school's data (features/pages). */
  Page: { title: string };
  Classwork: undefined;
  /** One class's week of periods with their times, subjects and teachers (Class timetables). */
  ClassTimetable: { classId: string; sectionId: string | null; label: string };
  /** One exam's time table: days, papers, time and classes (Exam). */
  ExamTimetable: { id: string; title: string; sub?: string; teacher?: boolean };
  /** The class work and homework of one subject, read in full (Teacher Daily Report). */
  DiaryRead: DiaryReading;
  DiaryWrite: { item: DiaryItem; date: string };
  AttendanceDay: undefined;
  /** The marks of one paper for one class (features/exams). */
  ExamMarks: { sheet: SheetRef; title: string };
  /** A page of the website that the app does not have. */
  ComingSoon: { title: string };
};

/** Opens a page of the website's menu: the app's own where it has one. */
export function openPage(
  navigation: Pick<NavigationProp<RootRoutes>, 'navigate'>,
  title: string,
) {
  if (title === 'Students') {
    navigation.navigate('Students');
  } else if (title === 'Add student') {
    navigation.navigate('AdmitStudent');
  } else if (title === 'Add teacher') {
    navigation.navigate('AddTeacher');
  } else if (title === 'My leave') {
    navigation.navigate('MyLeave');
  } else if (title === 'My documents') {
    navigation.navigate('MyDocuments');
  } else if (title === 'My class') {
    navigation.navigate('MyClass');
  } else if (title === 'Class attendance') {
    navigation.navigate('MyClass', { view: 'attendance' });
  } else if (title === 'CW & Homework') {
    navigation.navigate('Classwork');
  } else if (title === 'Student attendance') {
    navigation.navigate('AttendanceDay');
  } else if (PAGES[title]) {
    navigation.navigate('Page', { title });
  } else {
    navigation.navigate('ComingSoon', { title });
  }
}

export const useRootNavigation = () =>
  useNavigation<NavigationProp<RootRoutes>>();
