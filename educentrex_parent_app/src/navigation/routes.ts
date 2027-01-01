/** Every page, and the tab the bottom bar is on. */
import {
  createNavigationContainerRef,
  useNavigation,
  useRoute,
  type RouteProp,
} from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { create } from 'zustand';
import type { SchoolChoice } from '@/features/auth/api';

export type RootStackParamList = {
  Login: undefined;
  Otp: { mobile: string; wait: number; devOtp?: string };
  ChooseSchool: { selectionToken: string; schools: SchoolChoice[] };
  Main: undefined;
  Timetable: undefined;
  Performance: undefined;
  Bus: undefined;
  Fees: undefined;
  Leave: undefined;
  Calendar: undefined;
  Notifications: undefined;
  Chat: undefined;
  ChatThread: { userId: string; name: string };
  Profile: undefined;
  IdCard: undefined;
  ChildDocuments: undefined;
  Pickup: undefined;
  AdmitCard: { examId: string };
  ReportCard: { examId: string };
};

export const navigationRef = createNavigationContainerRef<RootStackParamList>();

export const useRootNavigation = () =>
  useNavigation<NativeStackNavigationProp<RootStackParamList>>();

export const useRootRoute = <K extends keyof RootStackParamList>() =>
  useRoute<RouteProp<RootStackParamList, K>>();

export type TabKey = 'home' | 'attendance' | 'diary' | 'exams' | 'more';

export const useTab = create<{ tab: TabKey; open: (tab: TabKey) => void }>(
  set => ({ tab: 'home', open: tab => set({ tab }) }),
);
