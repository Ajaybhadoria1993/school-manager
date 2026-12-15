import { cleanMobile, isMobile } from '@/features/auth/model';
import { roomName } from '@/core/utils/room';
import { rupees } from '@/core/utils/money';
import { busState } from '@/features/bus/model';
import { targetOf } from '@/features/notifications/open';
import { bySubject } from '@/features/performance/model';
import { openDay } from '@/features/timetable/model';

it('takes the last ten digits of a pasted number', () => {
  expect(cleanMobile('+91 90000-00001')).toBe('9000000001');
  expect(isMobile('9000000001')).toBe(true);
  expect(isMobile('5000000001')).toBe(false);
});

it('writes money the Indian way', () => {
  expect(rupees(125000)).toBe('₹1,25,000');
  expect(rupees(1234567.5)).toBe('₹12,34,567.50');
  expect(rupees(500)).toBe('₹500');
});

it('says what the bus is doing', () => {
  const bus = (live: null, lastSeenSeconds: number | null) => ({
    assigned: true,
    tracking: { enabled: true, live, lastSeenSeconds },
  });
  expect(busState(bus(null, null)).label).toBe('Not started');
  expect(busState(bus(null, 7200)).detail).toBe('Last seen 2 h ago.');
  expect(busState({ assigned: true }).label).toBe('Tracking off');
  // A live bus the driver has paused is standing, and the reason is told.
  const standing = busState({
    assigned: true,
    tracking: {
      enabled: true,
      live: { lat: 1, lng: 2, speedKmph: 0, ageSeconds: 4 },
      lastSeenSeconds: 4,
      paused: { reason: 'Puncture' },
    },
  });
  expect(standing.label).toBe('Bus stopped');
  expect(standing.detail).toBe('Puncture');
});

it('averages each subject over exams and tests, best first', () => {
  const result = (percent: number) => ({
    marks: percent,
    absent: false,
    percent,
  });
  expect(
    bySubject(
      {
        items: [
          {
            papers: [
              { subject: { id: '1', name: 'English' }, result: result(50) },
              { subject: { id: '2', name: 'Maths' }, result: null },
            ],
          } as never,
        ],
      },
      {
        upcoming: [],
        average: 80,
        results: [
          { subjectName: 'English', percent: 70 } as never,
          { subjectName: 'Maths', percent: 90 } as never,
        ],
      },
    ),
  ).toEqual([
    { subject: 'Maths', percent: 90 },
    { subject: 'English', percent: 60 },
  ]);
});

it('opens the time table on today, else the first day', () => {
  const table = {
    days: [
      { day: 1, name: 'Monday', slots: [] },
      { day: 2, name: 'Tuesday', slots: [] },
    ],
  } as never;
  expect(openDay(table, '2026-12-15')).toBe(2);
  expect(openDay(table, '2026-12-13')).toBe(1);
});

it('opens the page a notification is about', () => {
  expect(targetOf('attendance.saved')).toEqual({ tab: 'attendance' });
  expect(targetOf('exam.marks')).toEqual({ tab: 'exams' });
  expect(targetOf('fees.due')).toEqual({ page: 'Fees' });
  expect(targetOf('school.activity')).toBeNull();
});

it('says Room only before a bare room number', () => {
  expect(roomName('408')).toBe('Room 408');
  expect(roomName('12A')).toBe('Room 12A');
  expect(roomName('Room 408')).toBe('Room 408');
  expect(roomName('Science Lab')).toBe('Science Lab');
});
