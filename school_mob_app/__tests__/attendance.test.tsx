/** The Attendance tab shows the same day of every class as the website. */
import React from 'react';
import { Text, TextInput } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { authedApi } from '@/core/network/apiClient';
import { useSession } from '@/core/session/sessionStore';
import type { AuthUser } from '@/core/session/types';
import { addDays, todayInIndia } from '@/core/utils/dates';
import { cameCount, missedCount } from '@/features/attendance/model';
import { AttendanceScreen } from '@/features/attendance/ui/AttendanceScreen';

const counts = (present: number, absent: number, late = 0, leave = 0) => ({
  present,
  absent,
  late,
  half_day: 0,
  leave,
});

const day = (date: string) => ({
  date,
  holiday: null,
  groups: [
    {
      classId: 'c5',
      sectionId: null,
      label: 'Class 5',
      classTeacher: { id: 't1', name: 'Meena Rao' },
      saved: true,
      total: 3,
      counts: counts(1, 1, 0, 1),
      students: [
        {
          id: 's1',
          name: 'Asha Verma',
          admissionNumber: 'ADM-1',
          rollNumber: 1,
          position: 1,
          status: 'present',
          reason: null,
        },
        {
          id: 's2',
          name: 'Rohit Jain',
          admissionNumber: 'ADM-2',
          rollNumber: 2,
          position: 2,
          status: 'absent',
          reason: 'Fever',
        },
        {
          id: 's3',
          name: 'Mona Das',
          admissionNumber: 'ADM-3',
          rollNumber: 3,
          position: 3,
          status: 'leave',
          reason: 'Wedding',
          leave: {
            fromDate: '2026-12-05',
            toDate: '2026-12-07',
            days: 3,
            reason: 'Wedding',
          },
        },
      ],
    },
    {
      classId: 'c6',
      sectionId: null,
      label: 'Class 6',
      classTeacher: null,
      saved: false,
      total: 30,
      counts: counts(0, 0),
      students: [],
    },
  ],
  summary: { students: 32, classes: 2, taken: 1, counts: counts(1, 1) },
});

const asked: Record<string, unknown>[] = [];
let holiday: { title: string } | null = null;
/** Whether the school may hand a class's attendance over on this day. */
let canGive = false;
const puts: unknown[] = [];

function serve() {
  authedApi.defaults.adapter = async config => {
    const url = String(config.url);
    const params = (config.params ?? {}) as Record<string, unknown>;
    let data: unknown;
    if (url === '/classroom/attendance/access') {
      if (config.method === 'put') {
        puts.push(JSON.parse(String(config.data)));
      }
      data = {
        classId: 'c5',
        sectionId: null,
        label: 'Class 5',
        date: todayInIndia(),
        classTeacher: { id: 't', name: 'Poonam Jain' },
        given: null,
        teachers: [{ id: 't9', name: 'Kiran Rao' }],
      };
    } else if (url === '/attendance/students/day') {
      asked.push(params);
      data = {
        ...day(String(params.date)),
        holiday,
        ...(canGive ? { canGive: true } : {}),
      };
    } else if (url === '/classroom/attendance/register') {
      asked.push({ register: true, ...params });
      data = {
        label: 'Class 5',
        from: params.from,
        to: params.to,
        days: [],
        students: [
          {
            id: 's2',
            name: 'Rohit Jain',
            admissionNumber: 'ADM-2',
            rollNumber: 2,
            records: [
              { date: '2026-12-02', status: 'absent' },
              { date: '2026-12-03', status: 'late' },
            ],
            tally: {
              present: 0,
              absent: 1,
              late: 1,
              leave: 0,
              days: 2,
              percent: 50,
            },
          },
        ],
        summary: {
          students: 1,
          present: 0,
          absent: 1,
          late: 1,
          leave: 0,
          percent: 50,
        },
      };
    } else if (url === '/academics/structure') {
      data = { classes: [{ id: 'c5', name: 'Class 5', sections: [] }] };
    }
    return {
      status: 200,
      statusText: '',
      headers: {},
      config,
      data: { success: true, data },
    };
  };
}

let client: QueryClient;
let tree: ReactTestRenderer.ReactTestRenderer;

const settle = async () => {
  for (let i = 0; i < 5; i += 1) {
    await act(async () => {
      await new Promise<void>(resolve => setTimeout(resolve, 0));
    });
  }
};

const words = () =>
  tree.root
    .findAllByType(Text)
    .map(node => [node.props.children].flat().join(''))
    .join('\n');

/** The last match: a class is both a chip at the top and a card below. */
const press = async (label: string) => {
  const target = tree.root
    .findAll(
      node =>
        node.props.accessibilityLabel === label &&
        typeof node.props.onPress === 'function',
    )
    .at(-1);
  await act(async () => target?.props.onPress());
  await settle();
};

async function show() {
  client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  await act(async () => {
    tree = ReactTestRenderer.create(
      <QueryClientProvider client={client}>
        <AttendanceScreen tab />
      </QueryClientProvider>,
    );
  });
  await settle();
}

beforeEach(() => {
  asked.length = 0;
  holiday = null;
  canGive = false;
  puts.length = 0;
  serve();
  useSession.setState({
    user: {
      id: 'u',
      name: 'Head',
      role: 'school_admin',
      tenantId: 's1',
    } as AuthUser,
  });
});

afterEach(async () => {
  await act(async () => tree?.unmount());
  client?.clear();
});

it('counts a late child as there and leave as not there', () => {
  expect(cameCount(counts(10, 2, 3, 1))).toBe(13);
  expect(missedCount(counts(10, 2, 3, 1))).toBe(3);
});

describe('handing a class’s attendance to a teacher', () => {
  it('is done from the opened class', async () => {
    canGive = true;
    await show();
    await press('Class 5');
    await press('Give to another teacher');
    await press('Teacher');
    await press('Kiran Rao');
    await press('Save');
    expect(puts).toEqual([
      {
        classId: 'c5',
        sectionId: null,
        date: todayInIndia(),
        teacherId: 't9',
      },
    ]);
  });

  it('keeps what is being typed in From while the new day is read', async () => {
    canGive = true;
    await show();
    await press('Class 5');
    await press('Give to another teacher');
    const box = () =>
      tree.root
        .findAllByType(TextInput)
        .find(n => n.props.accessibilityLabel === 'From day')!;
    // One digit already makes a day with the month and year there: the window must not be drawn again from nothing.
    const digit = todayInIndia().endsWith('-03') ? '4' : '3';
    await act(async () => box().props.onChangeText(digit));
    await settle();
    expect(box().props.value).toBe(digit);
  });
});

describe('the day of every class', () => {
  it('opens on today with the numbers and each class', async () => {
    await show();
    expect(asked[0]).toEqual({ date: todayInIndia() });
    const text = words();
    expect(text).toContain('Class 5');
    expect(text).toContain('Class teacher: Meena Rao');
    expect(text).toContain('1 of 2');
    expect(text).toContain('classes taken');
    // Class 6 took nothing.
    expect(text).toContain('Not taken');
    // The children are under their class once it is opened.
    expect(text).not.toContain('Rohit Jain');
    await press('Class 5');
    expect(words()).toContain('Rohit Jain');
    expect(words()).toContain('Fever');
  });

  it('says from which day to which a child is on leave, and why', async () => {
    await show();
    await press('Class 5');
    expect(words()).toContain('On leave 5 Dec to 7 Dec (3 days): Wedding');
  });

  it('opens the register of a class: the days a child did not come', async () => {
    await show();
    await press('Class 5');
    await press('Register of Class 5');
    const call = asked.find(a => a.register);
    expect(call).toMatchObject({ classId: 'c5', sectionId: 'none' });
    const text = words();
    expect(text).toContain('Rohit Jain');
    expect(text).toContain('1 came · 1 absent · 0 leave · 1 late');
    expect(text).toContain('Absent: 2 Dec');
    expect(text).toContain('Late: 3 Dec');
    await press('Day of Class 5');
    expect(words()).toContain('Mona Das');
  });

  it('goes to the day before, and never past today', async () => {
    await show();
    await press('Previous day');
    expect(asked.at(-1)).toEqual({ date: addDays(todayInIndia(), -1) });
    await press('Next day');
    expect(asked.at(-1)).toEqual({ date: todayInIndia() });
    const next = tree.root.find(
      node => node.props.accessibilityLabel === 'Next day',
    );
    expect(next.props.accessibilityState.disabled).toBe(true);
  });

  it('searches on the server and opens what is found', async () => {
    await show();
    const box = tree.root.findByType(TextInput);
    await act(async () => box.props.onChangeText('rohit'));
    await act(async () => {
      await new Promise<void>(resolve => setTimeout(resolve, 450));
    });
    await settle();
    expect(asked.at(-1)).toEqual({ date: todayInIndia(), search: 'rohit' });
    expect(words()).toContain('Rohit Jain');
  });

  it('says so on a holiday', async () => {
    holiday = { title: 'Diwali' };
    await show();
    expect(words()).toContain('Holiday: Diwali');
  });
});
