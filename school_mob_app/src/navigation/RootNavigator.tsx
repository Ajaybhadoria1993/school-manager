import React from 'react';
import { StyleSheet, View } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useSession } from '@/core/session/sessionStore';
import { colors } from '@/core/theme/theme';
import { ForgotPasswordScreen } from '@/features/auth/ui/ForgotPasswordScreen';
import { LoginScreen } from '@/features/auth/ui/LoginScreen';
import { SplashScreen } from '@/features/auth/ui/SplashScreen';
import { AttendanceScreen } from '@/features/attendance/ui/AttendanceScreen';
import { QrScanScreen } from '@/features/attendance/ui/QrScanScreen';
import { ClassworkScreen } from '@/features/classwork/ui/ClassworkScreen';
import { SyllabusTargetScreen } from '@/features/syllabus/ui/SyllabusTargetScreen';
import { AddClassTestScreen } from '@/features/classtests/ui/AddClassTestScreen';
import { ClassTestMarksScreen } from '@/features/classtests/ui/ClassTestMarksScreen';
import { ExamMarksScreen } from '@/features/exams/ui/ExamMarksScreen';
import { ReportCardsScreen } from '@/features/exams/ui/ReportCardsScreen';
import { SendToParentsScreen } from '@/features/exams/ui/SendToParentsScreen';
import { PaidLeaveScreen } from '@/features/attendance/ui/PaidLeaveScreen';
import { StudentSubjectsScreen } from '@/features/students/subjects/StudentSubjectsScreen';
import { SubjectResultScreen } from '@/features/exams/ui/SubjectResultScreen';
import { StudentResultScreen } from '@/features/exams/ui/StudentResultScreen';
import { MarksheetScreen } from '@/features/exams/ui/MarksheetScreen';
import { DiaryWriteScreen } from '@/features/classwork/ui/DiaryWriteScreen';
import { ClassTimetableScreen } from '@/features/timetable/ui/ClassTimetableScreen';
import { TimeTableScreen } from '@/features/timetable/ui/TimeTableScreen';
import { ExamTimetableScreen } from '@/features/exams/ui/ExamTimetableScreen';
import { DiaryReadScreen } from '@/features/pages/ui/DiaryReadScreen';
import { PageViewScreen } from '@/features/pages/ui/PageViewScreen';
import { HistoryScreen } from '@/features/history/ui/HistoryScreen';
import { CalendarScreen } from '@/features/calendar/ui/CalendarScreen';
import { NotificationsScreen } from '@/features/notifications/ui/NotificationsScreen';
import { ChatReportsScreen } from '@/features/chat/ui/ChatReportsScreen';
import { ChatThreadScreen } from '@/features/chat/ui/ChatThreadScreen';
import { FeedbackInboxScreen } from '@/features/feedback/ui/FeedbackInboxScreen';
import { FeedbackScreen } from '@/features/feedback/ui/FeedbackScreen';
import { PickChildScreen } from '@/features/feedback/ui/PickChildScreen';
import { StudentFeedbackScreen } from '@/features/feedback/ui/StudentFeedbackScreen';
import { MyLeaveScreen } from '@/features/leave/ui/MyLeaveScreen';
import { LetterScreen } from '@/features/office/ui/LetterScreen';
import { AddExpenseScreen } from '@/features/accounts/ui/AddExpenseScreen';
import { ClassFeesScreen } from '@/features/accounts/ui/ClassFeesScreen';
import { CollectFeeScreen } from '@/features/accounts/ui/CollectFeeScreen';
import { StudentFeesScreen } from '@/features/accounts/ui/StudentFeesScreen';
import { PaySalaryScreen } from '@/features/accounts/ui/PaySalaryScreen';
import { EventFormScreen } from '@/features/events/ui/EventFormScreen';
import { EventPayScreen } from '@/features/events/ui/EventPayScreen';
import { EventScreen } from '@/features/events/ui/EventScreen';
import { EventsScreen } from '@/features/events/ui/EventsScreen';
import { MakeLetterScreen } from '@/features/office/ui/MakeLetterScreen';
import { MyDocumentsScreen } from '@/features/office/ui/MyDocumentsScreen';
import { MyBusScreen } from '@/features/personbus/ui/MyBusScreen';
import { RequestsScreen } from '@/features/requests/ui/RequestsScreen';
import { MyClassScreen } from '@/features/myclass/ui/MyClassScreen';
import { AddTeacherScreen } from '@/features/teachers/add/ui/AddTeacherScreen';
import { AddStaffScreen } from '@/features/staff/add/ui/AddStaffScreen';
import { AddInquiryScreen } from '@/features/inquiries/ui/AddInquiryScreen';
import { PickupScreen } from '@/features/office/ui/PickupScreen';
import { AddPersonScreen } from '@/features/inquiries/ui/AddPersonScreen';
import { AdmitStudentScreen } from '@/features/students/admit/ui/AdmitStudentScreen';
import { FillInScreen } from '@/features/students/fillIn/ui/FillInScreen';
import { StudentDetailScreen } from '@/features/students/ui/StudentDetailScreen';
import { AttendanceSummaryScreen } from '@/features/attendance/ui/AttendanceSummaryScreen';
import { StudentsScreen } from '@/features/students/ui/StudentsScreen';
import { AppButton } from '@/shared/ui/AppButton';
import { AppText } from '@/shared/ui/AppText';
import { Backdrop } from '@/shared/ui/Gradient';
import { Card, IconTile } from '@/shared/ui/kit';
import { ComingSoon } from './ComingSoon';
import { FeatureScreen } from './FeatureScreen';
import { MainScreen } from './MainScreen';
import { navigationRef, type RootRoutes } from './routes';
import { useActivityPing } from './useActivityPing';
import { useLiveUpdates } from './useLiveUpdates';
import { usePush } from './usePush';

const Stack = createNativeStackNavigator<RootRoutes>();

/** Signed in before, but the server cannot be reached now. */
function Offline() {
  const notice = useSession(s => s.notice);
  const restore = useSession(s => s.restore);
  const signOut = useSession(s => s.signOut);
  return (
    <View style={styles.offline}>
      <Backdrop />
      <Card style={styles.card}>
        <IconTile icon="swap" tone="amber" size={52} />
        <AppText weight={600} color={colors.muted} style={styles.text}>
          {notice ?? 'Could not reach the server.'}
        </AppText>
        <AppButton title="Try again" onPress={() => void restore()} />
        <AppButton title="Sign out" ghost onPress={() => void signOut()} />
      </Card>
    </View>
  );
}

export function RootNavigator() {
  const status = useSession(s => s.status);
  useLiveUpdates();
  useActivityPing();
  usePush();

  if (status === 'loading') {
    return <SplashScreen />;
  }
  if (status === 'offline') {
    return <Offline />;
  }
  return (
    <NavigationContainer ref={navigationRef}>
      <Stack.Navigator
        screenOptions={{ headerShown: false, animation: 'slide_from_right' }}
        screenLayout={({ children, route, navigation }) => (
          <FeatureScreen
            name={route.name}
            params={route.params}
            onBack={() => navigation.goBack()}
          >
            {children}
          </FeatureScreen>
        )}
      >
        {status === 'signedOut' ? (
          <>
            <Stack.Screen name="Login" component={LoginScreen} />
            <Stack.Screen
              name="ForgotPassword"
              component={ForgotPasswordScreen}
            />
          </>
        ) : (
          <>
            <Stack.Screen name="Main" component={MainScreen} />
            <Stack.Screen
              name="Notifications"
              component={NotificationsScreen}
            />
            <Stack.Screen name="Calendar">
              {({ navigation }) => (
                <CalendarScreen onBack={() => navigation.goBack()} />
              )}
            </Stack.Screen>
            <Stack.Screen name="Students">
              {({ navigation }) => (
                <StudentsScreen onBack={() => navigation.goBack()} />
              )}
            </Stack.Screen>
            <Stack.Screen name="ChatThread">
              {({ navigation, route }) => (
                <ChatThreadScreen
                  userId={route.params.userId}
                  name={route.params.name}
                  onBack={() => navigation.goBack()}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="ChatReports">
              {({ navigation }) => (
                <ChatReportsScreen onBack={() => navigation.goBack()} />
              )}
            </Stack.Screen>
            <Stack.Screen name="Feedback">
              {({ navigation }) => (
                <FeedbackScreen
                  onBack={() => navigation.goBack()}
                  onOpen={student =>
                    navigation.navigate('StudentFeedback', {
                      studentId: student.id,
                      name: student.name,
                    })
                  }
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="FeedbackInbox">
              {({ navigation }) => (
                <FeedbackInboxScreen
                  onBack={() => navigation.goBack()}
                  onWrite={() => navigation.navigate('PickFeedbackChild')}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="PickFeedbackChild">
              {({ navigation }) => (
                <PickChildScreen
                  onBack={() => navigation.goBack()}
                  onPick={child =>
                    // The child's feedback page in its place: Back from it returns to the Inbox.
                    navigation.replace('StudentFeedback', {
                      studentId: child.id,
                      name: child.name,
                    })
                  }
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="StudentFeedback">
              {({ navigation, route }) => (
                <StudentFeedbackScreen
                  studentId={route.params.studentId}
                  name={route.params.name}
                  onBack={() => navigation.goBack()}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="MyLeave">
              {({ navigation }) => (
                <MyLeaveScreen onBack={() => navigation.goBack()} />
              )}
            </Stack.Screen>
            <Stack.Screen name="Letter">
              {({ navigation, route }) => (
                <LetterScreen
                  id={route.params.id}
                  onBack={() => navigation.goBack()}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="MakeLetter">
              {({ navigation, route }) => (
                <MakeLetterScreen
                  type={route.params.type}
                  personId={route.params.personId}
                  kind={route.params.kind}
                  onBack={() => navigation.goBack()}
                  onDone={() => navigation.goBack()}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="CollectFee">
              {({ navigation, route }) => (
                <CollectFeeScreen
                  {...route.params}
                  onBack={() => navigation.goBack()}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="ClassFees">
              {({ navigation, route }) => (
                <ClassFeesScreen
                  {...route.params}
                  onBack={() => navigation.goBack()}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="StudentFees">
              {({ navigation, route }) => (
                <StudentFeesScreen
                  {...route.params}
                  onBack={() => navigation.goBack()}
                  onCollect={p => navigation.navigate('CollectFee', p)}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="Events">
              {({ navigation }) => (
                <EventsScreen
                  onBack={() => navigation.goBack()}
                  onOpen={id => navigation.navigate('Event', { id })}
                  onAdd={() => navigation.navigate('EventForm')}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="Event">
              {({ navigation, route }) => (
                <EventScreen
                  id={route.params.id}
                  onBack={() => navigation.goBack()}
                  onChange={id => navigation.navigate('EventForm', { id })}
                  onTake={p => navigation.navigate('EventPay', p)}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="EventForm">
              {({ navigation, route }) => (
                <EventFormScreen
                  id={route.params?.id}
                  onBack={() => navigation.goBack()}
                  onSaved={id =>
                    route.params?.id
                      ? navigation.goBack()
                      : navigation.replace('Event', { id })
                  }
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="EventPay">
              {({ navigation, route }) => (
                <EventPayScreen
                  {...route.params}
                  onBack={() => navigation.goBack()}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="AddExpense">
              {({ navigation }) => (
                <AddExpenseScreen onBack={() => navigation.goBack()} />
              )}
            </Stack.Screen>
            <Stack.Screen name="PaySalary">
              {({ navigation, route }) => (
                <PaySalaryScreen
                  {...route.params}
                  onBack={() => navigation.goBack()}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="Requests">
              {({ navigation }) => (
                <RequestsScreen onBack={() => navigation.goBack()} />
              )}
            </Stack.Screen>
            <Stack.Screen name="MyBus">
              {({ navigation }) => (
                <MyBusScreen onBack={() => navigation.goBack()} />
              )}
            </Stack.Screen>
            <Stack.Screen name="MyDocuments">
              {({ navigation }) => (
                <MyDocumentsScreen onBack={() => navigation.goBack()} />
              )}
            </Stack.Screen>
            <Stack.Screen name="PersonDocuments">
              {({ navigation, route }) => (
                <MyDocumentsScreen
                  base={route.params.base}
                  files={route.params.files}
                  person={route.params.name}
                  onBack={() => navigation.goBack()}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="MyClass">
              {({ navigation, route }) => (
                <MyClassScreen
                  initialView={route.params?.view}
                  asked={
                    route.params?.classId
                      ? {
                          classId: route.params.classId,
                          sectionId: route.params.sectionId ?? null,
                        }
                      : null
                  }
                  onBack={() => navigation.goBack()}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="MyPeriods">
              {({ navigation, route }) => (
                <TimeTableScreen
                  day={route.params?.date}
                  onBack={() => navigation.goBack()}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="Student">
              {({ navigation, route }) => (
                <StudentDetailScreen
                  id={route.params.id}
                  onBack={() => navigation.goBack()}
                  onDocuments={name =>
                    navigation.navigate('PersonDocuments', {
                      base: `/students/${route.params.id}/profile`,
                      files: `/students/${route.params.id}/files`,
                      name,
                    })
                  }
                  onAttendance={name =>
                    navigation.navigate('AttendanceSummary', {
                      kind: 'student',
                      id: route.params.id,
                      name,
                    })
                  }
                  onFees={name =>
                    navigation.navigate('StudentFees', {
                      studentId: route.params.id,
                      name,
                    })
                  }
                  onFillIn={() =>
                    navigation.navigate('StudentFillIn', {
                      id: route.params.id,
                    })
                  }
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="AttendanceSummary">
              {({ navigation, route }) => (
                <AttendanceSummaryScreen
                  {...route.params}
                  onBack={() => navigation.goBack()}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="StudentFillIn">
              {({ navigation, route }) => (
                <FillInScreen
                  id={route.params.id}
                  onBack={() => navigation.goBack()}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="AdmitStudent">
              {({ navigation, route }) => (
                <AdmitStudentScreen
                  inquiryId={route.params?.inquiryId}
                  inquiryChildId={route.params?.inquiryChildId}
                  onBack={() => navigation.goBack()}
                  onDone={id => navigation.replace('Student', { id })}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="AddTeacher">
              {({ navigation }) => (
                <AddTeacherScreen onBack={() => navigation.goBack()} />
              )}
            </Stack.Screen>
            <Stack.Screen name="AddStaff">
              {({ navigation }) => (
                <AddStaffScreen onBack={() => navigation.goBack()} />
              )}
            </Stack.Screen>
            <Stack.Screen name="AddInquiry">
              {({ navigation, route }) =>
                route.params?.kind ? (
                  <AddPersonScreen
                    kind={route.params.kind}
                    onBack={() => navigation.goBack()}
                  />
                ) : (
                  <AddInquiryScreen
                    inquiryId={route.params?.inquiryId}
                    onBack={() => navigation.goBack()}
                  />
                )
              }
            </Stack.Screen>
            <Stack.Screen name="Pickup">
              {({ navigation, route }) => (
                <PickupScreen
                  studentId={route.params?.studentId}
                  onBack={() => navigation.goBack()}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="Page">
              {({ navigation, route }) => (
                <PageViewScreen
                  {...route.params}
                  onBack={() => navigation.goBack()}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="Classwork">
              {({ navigation, route }) => (
                <ClassworkScreen
                  day={route.params?.date}
                  start={route.params?.view}
                  onBack={() => navigation.goBack()}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="SyllabusTarget">
              {({ navigation }) => (
                <SyllabusTargetScreen onBack={() => navigation.goBack()} />
              )}
            </Stack.Screen>
            <Stack.Screen name="ClassTimetable">
              {({ navigation, route }) => (
                <ClassTimetableScreen
                  classId={route.params.classId}
                  sectionId={route.params.sectionId}
                  label={route.params.label}
                  onBack={() => navigation.goBack()}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="ExamTimetable">
              {({ navigation, route }) => (
                <ExamTimetableScreen
                  id={route.params.id}
                  title={route.params.title}
                  sub={route.params.sub}
                  teacher={route.params.teacher}
                  onBack={() => navigation.goBack()}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="DiaryRead">
              {({ navigation, route }) => (
                <DiaryReadScreen
                  reading={route.params}
                  onBack={() => navigation.goBack()}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="DiaryWrite">
              {({ navigation, route }) => (
                <DiaryWriteScreen
                  item={route.params.item}
                  date={route.params.date}
                  onBack={() => navigation.goBack()}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="ClassTestMarks">
              {({ navigation, route }) => (
                <ClassTestMarksScreen
                  id={route.params.id}
                  title={route.params.title}
                  onBack={() => navigation.goBack()}
                  onChange={() =>
                    navigation.navigate('AddClassTest', { id: route.params.id })
                  }
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="AddClassTest">
              {({ navigation, route }) => (
                <AddClassTestScreen
                  testId={route.params?.id}
                  onBack={() => navigation.goBack()}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="ExamMarks">
              {({ navigation, route }) => (
                <ExamMarksScreen
                  sheetRef={route.params.sheet}
                  title={route.params.title}
                  onBack={() => navigation.goBack()}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="ReportCards">
              {({ navigation, route }) => (
                <ReportCardsScreen
                  {...route.params}
                  onBack={() => navigation.goBack()}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="SendToParents">
              {({ navigation, route }) => (
                <SendToParentsScreen
                  {...route.params}
                  onPreview={() =>
                    navigation.navigate('ReportCards', route.params)
                  }
                  onBack={() => navigation.goBack()}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="SubjectResult">
              {({ navigation, route }) => (
                <SubjectResultScreen
                  {...route.params}
                  onBack={() => navigation.goBack()}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="StudentResult">
              {({ navigation, route }) => (
                <StudentResultScreen
                  {...route.params}
                  onBack={() => navigation.goBack()}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="Marksheet">
              {({ navigation, route }) => (
                <MarksheetScreen
                  {...route.params}
                  onBack={() => navigation.goBack()}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="AttendanceDay">
              {({ navigation, route }) => (
                <AttendanceScreen
                  asked={route.params}
                  onBack={() => navigation.goBack()}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="QrScan">
              {({ navigation }) => (
                <QrScanScreen onBack={() => navigation.goBack()} />
              )}
            </Stack.Screen>
            <Stack.Screen name="StudentSubjects">
              {({ navigation, route }) => (
                <StudentSubjectsScreen
                  {...route.params}
                  onBack={() => navigation.goBack()}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="PaidLeave">
              {({ navigation }) => (
                <PaidLeaveScreen onBack={() => navigation.goBack()} />
              )}
            </Stack.Screen>
            <Stack.Screen name="History">
              {({ navigation, route }) => (
                <HistoryScreen
                  scope={route.params}
                  onBack={() => navigation.goBack()}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="ComingSoon">
              {({ navigation, route }) => (
                <ComingSoon
                  title={route.params.title}
                  onBack={() => navigation.goBack()}
                />
              )}
            </Stack.Screen>
          </>
        )}
      </Stack.Navigator>
    </NavigationContainer>
  );
}

const styles = StyleSheet.create({
  offline: { flex: 1, justifyContent: 'center', padding: 20 },
  card: { alignItems: 'stretch', gap: 12, padding: 20 },
  text: { textAlign: 'center' },
});
