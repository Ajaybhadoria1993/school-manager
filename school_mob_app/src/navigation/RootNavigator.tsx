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
import { ClassworkScreen } from '@/features/classwork/ui/ClassworkScreen';
import { ExamMarksScreen } from '@/features/exams/ui/ExamMarksScreen';
import { DiaryWriteScreen } from '@/features/classwork/ui/DiaryWriteScreen';
import { ClassTimetableScreen } from '@/features/timetable/ui/ClassTimetableScreen';
import { ExamTimetableScreen } from '@/features/exams/ui/ExamTimetableScreen';
import { DiaryReadScreen } from '@/features/pages/ui/DiaryReadScreen';
import { PageViewScreen } from '@/features/pages/ui/PageViewScreen';
import { CalendarScreen } from '@/features/calendar/ui/CalendarScreen';
import { NotificationsScreen } from '@/features/notifications/ui/NotificationsScreen';
import { ChatThreadScreen } from '@/features/chat/ui/ChatThreadScreen';
import { MyLeaveScreen } from '@/features/leave/ui/MyLeaveScreen';
import { LetterScreen } from '@/features/office/ui/LetterScreen';
import { MyDocumentsScreen } from '@/features/office/ui/MyDocumentsScreen';
import { MyClassScreen } from '@/features/myclass/ui/MyClassScreen';
import { AddTeacherScreen } from '@/features/teachers/add/ui/AddTeacherScreen';
import { AdmitStudentScreen } from '@/features/students/admit/ui/AdmitStudentScreen';
import { StudentDetailScreen } from '@/features/students/ui/StudentDetailScreen';
import { StudentsScreen } from '@/features/students/ui/StudentsScreen';
import { AppButton } from '@/shared/ui/AppButton';
import { AppText } from '@/shared/ui/AppText';
import { Backdrop } from '@/shared/ui/Gradient';
import { Card, IconTile } from '@/shared/ui/kit';
import { ComingSoon } from './ComingSoon';
import { MainScreen } from './MainScreen';
import type { RootRoutes } from './routes';
import { useLiveUpdates } from './useLiveUpdates';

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

  if (status === 'loading') {
    return <SplashScreen />;
  }
  if (status === 'offline') {
    return <Offline />;
  }
  return (
    <NavigationContainer>
      <Stack.Navigator
        screenOptions={{ headerShown: false, animation: 'slide_from_right' }}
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
            <Stack.Screen name="MyDocuments">
              {({ navigation }) => (
                <MyDocumentsScreen onBack={() => navigation.goBack()} />
              )}
            </Stack.Screen>
            <Stack.Screen name="PersonDocuments">
              {({ navigation, route }) => (
                <MyDocumentsScreen
                  base={route.params.base}
                  person={route.params.name}
                  onBack={() => navigation.goBack()}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="MyClass">
              {({ navigation, route }) => (
                <MyClassScreen
                  initialView={route.params?.view}
                  onBack={() => navigation.goBack()}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="Student">
              {({ navigation, route }) => (
                <StudentDetailScreen
                  id={route.params.id}
                  onBack={() => navigation.goBack()}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="AdmitStudent">
              {({ navigation }) => (
                <AdmitStudentScreen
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
            <Stack.Screen name="Page">
              {({ navigation, route }) => (
                <PageViewScreen
                  title={route.params.title}
                  onBack={() => navigation.goBack()}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="Classwork">
              {({ navigation }) => (
                <ClassworkScreen onBack={() => navigation.goBack()} />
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
            <Stack.Screen name="ExamMarks">
              {({ navigation, route }) => (
                <ExamMarksScreen
                  sheetRef={route.params.sheet}
                  title={route.params.title}
                  onBack={() => navigation.goBack()}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="AttendanceDay">
              {({ navigation }) => (
                <AttendanceScreen onBack={() => navigation.goBack()} />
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
