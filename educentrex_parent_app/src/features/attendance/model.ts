import type { Tone } from '@/core/theme/theme';
import type { AttendanceStatus } from '../child/types';

export const STATUS: Record<AttendanceStatus, { label: string; tone: Tone }> = {
  present: { label: 'Present', tone: 'green' },
  absent: { label: 'Absent', tone: 'red' },
  late: { label: 'Present · Late', tone: 'amber' },
  half_day: { label: 'Half day', tone: 'blue' },
  leave: { label: 'Leave', tone: 'violet' },
};
