/** The signed-in home: the open tab's page and the bottom bar. */
import React, { useEffect } from 'react';
import { BackHandler, StyleSheet, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useSession } from '@/core/session/sessionStore';
import { may } from '@/core/session/types';
import { AttendanceScreen } from '@/features/attendance/AttendanceScreen';
import { DiaryScreen } from '@/features/diary/DiaryScreen';
import { ExamsScreen } from '@/features/exams/ExamsScreen';
import { HomeScreen } from '@/features/home/HomeScreen';
import { MoreScreen } from '@/features/more/MoreScreen';
import { BottomBar, type BarItem } from '@/shared/ui/BottomBar';
import { useTab, type TabKey } from './routes';

const PAGES: Record<TabKey, () => React.JSX.Element> = {
  home: HomeScreen,
  attendance: AttendanceScreen,
  diary: DiaryScreen,
  exams: ExamsScreen,
  more: MoreScreen,
};

export function MainScreen() {
  const user = useSession(s => s.user);
  const { tab, open } = useTab();

  const tabs: (BarItem<TabKey> | false)[] = [
    { key: 'home', label: 'Home', icon: 'home' },
    may(user, 'child.attendance') && {
      key: 'attendance',
      label: 'Attendance',
      icon: 'usercheck',
    },
    may(user, 'child.diary') && {
      key: 'diary',
      label: 'CW & HW',
      icon: 'book',
    },
    (may(user, 'child.exams') || may(user, 'child.diary')) && {
      key: 'exams',
      label: 'Exams',
      icon: 'award',
    },
    { key: 'more', label: 'More', icon: 'grid' },
  ];
  const items = tabs.filter((t): t is BarItem<TabKey> => !!t);
  const active = items.some(t => t.key === tab) ? tab : 'home';

  // The next parent to sign in starts at home.
  useEffect(() => () => useTab.getState().open('home'), []);

  // Back from a tab goes to Home before it leaves the app.
  useFocusEffect(
    React.useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        if (useTab.getState().tab === 'home') {
          return false;
        }
        open('home');
        return true;
      });
      return () => sub.remove();
    }, [open]),
  );

  const Page = PAGES[active];
  return (
    <View style={styles.page}>
      <Page />
      <BottomBar items={items} active={active} onSelect={open} />
    </View>
  );
}

const styles = StyleSheet.create({ page: { flex: 1 } });
