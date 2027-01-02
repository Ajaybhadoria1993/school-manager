/** Signed out: the sign-in pages. Signed in: the tabs and the pages over them. */
import React, { useEffect } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useQueryClient } from '@tanstack/react-query';
import { startPush } from '@/core/services/pushService';
import { connectLive, disconnectLive } from '@/core/services/socketService';
import { useSession } from '@/core/session/sessionStore';
import { tokenStorage } from '@/core/session/tokenStorage';
import { colors } from '@/core/theme/theme';
import { ChooseSchoolScreen } from '@/features/auth/ui/ChooseSchoolScreen';
import { LoginScreen } from '@/features/auth/ui/LoginScreen';
import { OtpScreen } from '@/features/auth/ui/OtpScreen';
import { SplashScreen } from '@/features/auth/ui/SplashScreen';
import { BusScreen } from '@/features/bus/BusScreen';
import { CalendarScreen } from '@/features/calendar/CalendarScreen';
import { announce } from '@/features/chat/announce';
import { CHAT_KEY } from '@/features/chat/api';
import { ChatScreen } from '@/features/chat/ChatScreen';
import { ChatThreadScreen } from '@/features/chat/ChatThreadScreen';
import { FeesScreen } from '@/features/fees/FeesScreen';
import { LeaveScreen } from '@/features/leave/LeaveScreen';
import { NotificationsScreen } from '@/features/notifications/NotificationsScreen';
import { announceNews } from '@/features/notifications/announce';
import { usePushTaps } from '@/features/notifications/usePushTaps';
import { PerformanceScreen } from '@/features/performance/PerformanceScreen';
import {
  AdmitCardScreen,
  IdCardScreen,
  ReportCardScreen,
} from '@/features/profile/Documents';
import { ProfileScreen } from '@/features/profile/ProfileScreen';
import { DocumentsScreen } from '@/features/documents/DocumentsScreen';
import { PickupScreen } from '@/features/pickup/PickupScreen';
import { TimetableScreen } from '@/features/timetable/TimetableScreen';
import { AppButton } from '@/shared/ui/AppButton';
import { AppText } from '@/shared/ui/AppText';
import { hideBanner } from '@/shared/ui/banner';
import { MainScreen } from './MainScreen';
import { navigationRef, type RootStackParamList } from './routes';

const Stack = createNativeStackNavigator<RootStackParamList>();

/** What the server pushes, and coming back to the app, read the open page again. */
function useLive(on: boolean) {
  const client = useQueryClient();
  useEffect(() => {
    if (!on) {
      return;
    }
    const again = () => void client.invalidateQueries();
    const chatAgain = () =>
      void client.invalidateQueries({ queryKey: CHAT_KEY });
    connectLive({
      onNews: item => {
        again();
        if (item) {
          announceNews(item);
        }
      },
      onChatMessage: message => {
        chatAgain();
        announce(message, useSession.getState().user?.id);
      },
      onChat: chatAgain,
      onSessionEnded: reason => {
        // The server has ended it already: the phone's token is thrown away.
        void tokenStorage.delete().then(() => useSession.getState().end(reason));
      },
    });
    const sub = AppState.addEventListener('change', state => {
      if (state === 'active') {
        again();
        // The school may have switched a section off meanwhile.
        void useSession.getState().refreshMe();
      }
    });
    return () => {
      sub.remove();
      disconnectLive();
      hideBanner();
    };
  }, [on, client]);
}

function Offline() {
  const notice = useSession(s => s.notice);
  const restore = useSession(s => s.restore);
  const signOut = useSession(s => s.signOut);
  return (
    <View style={styles.offline}>
      <AppText size={15} weight={600} style={styles.text}>
        {notice}
      </AppText>
      <AppButton title="Try again" onPress={() => void restore()} />
      <AppButton title="Sign out" ghost onPress={() => void signOut()} />
    </View>
  );
}

export function RootNavigator() {
  const status = useSession(s => s.status);
  useLive(status === 'signedIn');
  usePushTaps(status === 'signedIn');
  useEffect(() => {
    if (status === 'signedIn') {
      void startPush();
    }
  }, [status]);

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
      >
        {status === 'signedOut' ? (
          <>
            <Stack.Screen name="Login" component={LoginScreen} />
            <Stack.Screen name="Otp" component={OtpScreen} />
            <Stack.Screen name="ChooseSchool" component={ChooseSchoolScreen} />
          </>
        ) : (
          <>
            <Stack.Screen name="Main" component={MainScreen} />
            <Stack.Screen name="Timetable" component={TimetableScreen} />
            <Stack.Screen name="Performance" component={PerformanceScreen} />
            <Stack.Screen name="Bus" component={BusScreen} />
            <Stack.Screen name="Fees" component={FeesScreen} />
            <Stack.Screen name="Leave" component={LeaveScreen} />
            <Stack.Screen name="Calendar" component={CalendarScreen} />
            <Stack.Screen
              name="Notifications"
              component={NotificationsScreen}
            />
            <Stack.Screen name="Chat" component={ChatScreen} />
            <Stack.Screen name="ChatThread" component={ChatThreadScreen} />
            <Stack.Screen name="Profile" component={ProfileScreen} />
            <Stack.Screen name="IdCard" component={IdCardScreen} />
            <Stack.Screen name="ChildDocuments" component={DocumentsScreen} />
            <Stack.Screen name="Pickup" component={PickupScreen} />
            <Stack.Screen name="AdmitCard" component={AdmitCardScreen} />
            <Stack.Screen name="ReportCard" component={ReportCardScreen} />
          </>
        )}
      </Stack.Navigator>
    </NavigationContainer>
  );
}

const styles = StyleSheet.create({
  offline: {
    flex: 1,
    justifyContent: 'center',
    gap: 14,
    padding: 28,
    backgroundColor: colors.white,
  },
  text: { textAlign: 'center' },
});
