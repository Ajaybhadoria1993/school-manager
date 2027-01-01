/** The signed-in shell: the pages of the bottom bar, kept open once visited. */
import React, { useCallback, useEffect, useState } from 'react';
import { BackHandler, StyleSheet, View } from 'react-native';
import { useFocusEffect, type RouteProp } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { queryKeys } from '@/core/query/keys';
import { useUser } from '@/core/session/sessionStore';
import { appKindOf, canOnSchool, isDriver } from '@/core/utils/permissions';
import { CalendarScreen } from '@/features/calendar/ui/CalendarScreen';
import { AttendanceScreen } from '@/features/attendance/ui/AttendanceScreen';
import { AdminHome } from '@/features/home/ui/AdminHome';
import { DriverHome } from '@/features/home/ui/DriverHome';
import { ReceptionHome } from '@/features/home/ui/ReceptionHome';
import { StaffHome } from '@/features/home/ui/StaffHome';
import { TeacherHome } from '@/features/home/ui/TeacherHome';
import { MoreScreen } from '@/features/more/ui/MoreScreen';
import { chatApi } from '@/features/chat/api';
import { ChatScreen } from '@/features/chat/ui/ChatScreen';
import { MyLeaveScreen } from '@/features/leave/ui/MyLeaveScreen';
import { MyClassScreen } from '@/features/myclass/ui/MyClassScreen';
import { StudentsScreen } from '@/features/students/ui/StudentsScreen';
import { TimeTableScreen } from '@/features/timetable/ui/TimeTableScreen';
import { useFeaturesOff } from '@/core/features/features';
import { BottomBar } from '@/shared/ui/BottomBar';
import { VisitContext } from '@/shared/ui/scrollTop';
import { ComingSoon } from './ComingSoon';
import type { RootRoutes } from './routes';
import { tabsFor, type TabKey } from './tabs';

const TAB_FEATURE: Partial<Record<TabKey, string>> = {
  attendance: 'studentAttendance',
  chat: 'chat',
  leave: 'leave',
  calendar: 'calendar',
  timetable: 'timetable',
};

export function MainScreen({ route }: { route: RouteProp<RootRoutes, 'Main'> }) {
  // The page a pressed notification asks for.
  const asked = route.params;
  const user = useUser();
  const kind = appKindOf(user);
  const off = useFeaturesOff();
  const bar = tabsFor(kind, user).map(t => ({
    ...t,
    off: !!TAB_FEATURE[t.key] && off.includes(TAB_FEATURE[t.key]!),
  }));
  const unread = useQuery({
    queryKey: queryKeys.chatUnread,
    queryFn: chatApi.unread,
    enabled: bar.some(t => t.key === 'chat' && !t.off),
  }).data;
  const tabs = bar.map(t =>
    t.key === 'chat' && !t.off ? { ...t, count: unread } : t,
  );
  const [active, setActive] = useState<TabKey>('home');
  const [visited, setVisited] = useState<TabKey[]>(['home']);

  // How often each page was opened: it starts at its top every time.
  const [visits, setVisits] = useState<Partial<Record<TabKey, number>>>({});

  const open = useCallback((key: TabKey) => {
    setVisits(v => ({ ...v, [key]: (v[key] ?? 0) + 1 }));
    setActive(key);
    setVisited(list => (list.includes(key) ? list : [...list, key]));
  }, []);

  useEffect(() => {
    if (asked) {
      open(asked.tab);
    }
  }, [asked, open]);

  // Android back: first return to Home, then leave the app.
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        if (active === 'home') {
          return false;
        }
        open('home');
        return true;
      });
      return () => sub.remove();
    }, [active, open]),
  );

  const profile = () => open('more');

  const page = (key: TabKey) => {
    const tab = tabs.find(t => t.key === key);
    if (tab?.off) {
      return <ComingSoon tab off title={tab.label} />;
    }
    switch (key) {
      case 'home':
        return kind === 'admin' ? (
          <AdminHome
            onProfile={profile}
            onStudents={() => open('students')}
            onAttendance={() => open('attendance')}
          />
        ) : kind === 'teacher' ? (
          <TeacherHome
            onProfile={profile}
            onTimeTable={() => open('timetable')}
            onMore={() => open('more')}
          />
        ) : user.role === 'receptionist' &&
          canOnSchool(
            user,
            'attendance.view',
            'attendance.teachers',
            'attendance.staff',
            'inquiries.view',
          ) ? (
          // The front desk's day (2026-12-07), like the website's ReceptionHome.
          <ReceptionHome onProfile={profile} onLeave={() => open('leave')} />
        ) : isDriver(user) ? (
          <DriverHome onProfile={profile} />
        ) : (
          <StaffHome onProfile={profile} onLeave={() => open('leave')} />
        );
      case 'attendance':
        return <AttendanceScreen tab />;
      case 'chat':
        return <ChatScreen tab />;
      case 'leave':
        return <MyLeaveScreen tab />;
      case 'myclass':
        return <MyClassScreen tab />;
      case 'students':
        return <StudentsScreen tab />;
      case 'more':
        return <MoreScreen />;
      case 'timetable':
        return <TimeTableScreen />;
      case 'calendar':
        return <CalendarScreen tab />;
      default:
        return (
          <ComingSoon tab title={tabs.find(t => t.key === key)?.label ?? ''} />
        );
    }
  };

  return (
    <View style={styles.flex}>
      {visited.map(key => (
        <View key={key} style={key === active ? styles.flex : styles.hidden}>
          <VisitContext.Provider value={visits[key] ?? 0}>
            {page(key)}
          </VisitContext.Provider>
        </View>
      ))}
      <BottomBar items={tabs} active={active} onSelect={open} />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  hidden: { display: 'none' },
});
