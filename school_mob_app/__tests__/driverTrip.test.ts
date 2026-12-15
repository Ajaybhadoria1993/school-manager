import type { TripRoute } from '@/features/trip/api';
import { agoShort, etaMinutes, inWords, minutesOf, pickRoute, timeline } from '@/features/trip/driverTrip';

const route = (name: string, stops: [string, string | null, string | null][]): TripRoute => ({
  name,
  from: null,
  to: null,
  morningStart: null,
  afternoonStart: null,
  stops: stops.map(([n, pickupTime, dropTime]) => ({ name: n, pickupTime, dropTime })),
});
const MORNING = route('Arera Colony to School', [['Arera Colony', '07:10', '14:40'], ['Shahpura', '07:25', null], ['School gate', '07:50', null]]);

describe('a driver’s trip in words', () => {
  it('reads a time as minutes, and marks start, next and end', () => {
    expect(minutesOf('07:10')).toBe(430);
    expect(minutesOf(null)).toBeNull();
    const list = timeline(MORNING, minutesOf('07:15')!);
    expect(list.map(s => [s.name, s.kind, s.next])).toEqual([['Arera Colony', 'start', false], ['Shahpura', 'stop', true], ['School gate', 'end', false]]);
    expect(timeline(MORNING, minutesOf('08:00')!).some(s => s.next)).toBe(false);
  });

  it('works out the minutes to the school and picks the route still ahead', () => {
    expect(etaMinutes(MORNING, minutesOf('07:45')!)).toBe(5);
    expect(etaMinutes(MORNING, minutesOf('07:50')!)).toBeNull();
    const evening = route('School to Arera', [['School gate', '14:30', null], ['Arera Colony', '15:00', null]]);
    expect(pickRoute([MORNING, evening], minutesOf('10:00')!)).toBe(evening);
    expect(pickRoute([MORNING, evening], minutesOf('16:00')!)).toBe(MORNING);
    expect(pickRoute([], 0)).toBeNull();
  });

  it('says waits and ages the way a person does', () => {
    expect(inWords(45)).toBe('~45 min');
    expect(inWords(65)).toBe('~1 hr 5 min');
    expect(inWords(120)).toBe('~2 hr');
    expect(agoShort(9)).toBe('9 sec');
    expect(agoShort(150)).toBe('2 min');
    expect(agoShort(7300)).toBe('2 hr');
  });
});
