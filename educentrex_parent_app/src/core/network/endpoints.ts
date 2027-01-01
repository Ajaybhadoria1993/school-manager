/** Every address the app calls, in one place (docs/parent-app-login.md). Paths are relative to `baseUrl`. */
import { env } from '@/core/config/env';

const child = (id: string) => `/parent/children/${id}`;

export const ApiEndpoints = {
  baseUrl: `${env.origin}/api/v1`,
  socketOrigin: env.origin,

  sendOtp: '/parent-auth/send-otp',
  resendOtp: '/parent-auth/resend-otp',
  verifyOtp: '/parent-auth/verify-otp',
  selectSchool: '/parent-auth/select-school',
  switchSchool: '/parent-auth/switch-school',
  schools: '/parent/schools',
  refreshToken: '/auth/refresh',
  logout: '/auth/logout',
  me: '/auth/me',

  notifications: '/notifications',
  readAllNotifications: '/notifications/read-all',
  readNotification: (id: string) => `/notifications/${id}/read`,
  registerDevice: '/notifications/devices',
  removeDevice: '/notifications/devices/remove',
  calendar: '/classroom/calendar',

  chatPeople: '/chat/people',
  chatPerson: (userId: string) => `/chat/people/${userId}`,
  chatUnread: '/chat/unread',
  chatMessages: (userId: string) => `/chat/${userId}/messages`,
  chatRead: (userId: string) => `/chat/${userId}/read`,
  chatBlock: (userId: string) => `/chat/${userId}/block`,
  chatReport: (userId: string) => `/chat/${userId}/report`,
  chatHide: (userId: string, messageId: string) =>
    `/chat/${userId}/messages/${messageId}/hide`,

  children: '/parent/children',
  child,
  timetable: (id: string) => `${child(id)}/timetable`,
  specialDays: (id: string) => `${child(id)}/special-days`,
  attendance: (id: string) => `${child(id)}/attendance`,
  diary: (id: string) => `${child(id)}/diary`,
  diaryFile: (id: string, fileId: string) =>
    `${child(id)}/diary/files/${fileId}`,
  tests: (id: string) => `${child(id)}/tests`,
  exams: (id: string) => `${child(id)}/exams`,
  bus: (id: string) => `${child(id)}/bus`,
  fees: (id: string) => `${child(id)}/fees`,
  leaves: (id: string) => `${child(id)}/leaves`,
  cancelLeave: (id: string, leaveId: string) =>
    `${child(id)}/leaves/${leaveId}/cancel`,
  idCard: (id: string) => `${child(id)}/id-card`,
  admitCard: (id: string) => `${child(id)}/admit-card`,
  reportCard: (id: string) => `${child(id)}/report-card`,
  documents: (id: string) => `${child(id)}/documents`,
  document: (id: string, key: string) => `${child(id)}/documents/${key}`,
  pickups: (id: string) => `${child(id)}/pickups`,
  pickupPhoto: (id: string, pickupId: string) =>
    `${child(id)}/pickups/${pickupId}/photo`,
} as const;
