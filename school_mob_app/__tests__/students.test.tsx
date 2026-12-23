/** The Students page shows the same students the website does. */
import React from 'react';
import { Text, TextInput } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { authedApi } from '@/core/network/apiClient';
import { staleForAreas } from '@/core/realtime/liveData';
import { useSession } from '@/core/session/sessionStore';
import { tokenStorage } from '@/core/session/tokenStorage';
import type { AuthUser } from '@/core/session/types';
import {
  classLabel,
  listParams,
  profilePercent,
} from '@/features/students/model';
import { FillInScreen } from '@/features/students/fillIn/ui/FillInScreen';
import { StudentDetailScreen } from '@/features/students/ui/StudentDetailScreen';
import { StudentsScreen } from '@/features/students/ui/StudentsScreen';
import { ListRow } from '@/shared/ui/kit';

const mockNavigate = jest.fn();
jest.mock('@/navigation/routes', () => ({
  useRootNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn() }),
}));

const structure = {
  classes: [
    {
      id: 'c5',
      name: 'Class 5',
      sections: [
        { id: 'a', name: 'A' },
        { id: 'b', name: 'B' },
      ],
    },
    { id: 'c6', name: 'Class 6', sections: [{ id: 'z', name: 'A' }] },
  ],
};

const row = (id: string, name: string) => ({
  id,
  name,
  admissionNumber: `ADM-${id}`,
  formNumber: id === '1' ? 'F-77' : null,
  status: 'active',
  place: {
    classId: 'c5',
    className: 'Class 5',
    sectionId: 'a',
    sectionName: 'A',
    sectionCount: 2,
    rollNumber: 2,
  },
});

const detail = {
  ...row('1', 'Asha Verma'),
  gender: 'Female',
  dateOfBirth: '2016-04-09',
  admissionDate: '2026-04-01',
  address: {
    line1: '12 Park Road',
    line2: null,
    city: 'Indore',
    state: 'Madhya Pradesh',
    pincode: '452001',
  },
  bloodGroup: 'B+',
  category: null,
  previousSchool: null,
  rteSeat: false,
  bpl: false,
  guardians: [
    {
      id: 'g1',
      name: 'Priya Verma',
      relation: 'Mother',
      mobile: '9876543210',
      alternateMobile: null,
    },
  ],
  enrolments: [
    {
      id: 'e1',
      academicYear: { name: '2026-2027' },
      classId: 'c6',
      className: 'Class 6',
      sectionName: 'A',
      sectionCount: 1,
      rollNumber: 4,
    },
  ],
  siblings: [],
  inactive: null,
};

const asked: { url: string; params: Record<string, unknown> }[] = [];
const patched: { url: string; body: Record<string, unknown> }[] = [];
let busRoutes: { id: string; name: string; vehicle: string | null; stops: string[] }[] = [];
let ridingNow: object | null = null;
/** What the student lacks, as the server lists it (a bulk upload brings students without details). */
let lacking: string[] = [];
let withoutBasics = false;
const posted: { url: string; body: Record<string, unknown> }[] = [];

function serve() {
  authedApi.defaults.adapter = async config => {
    const url = String(config.url);
    const params = (config.params ?? {}) as Record<string, unknown>;
    if (config.method === 'post') {
      posted.push({ url, body: JSON.parse(String(config.data)) });
      return { status: 200, statusText: '', headers: {}, config, data: { success: true, data: {} } };
    }
    if (config.method === 'patch') {
      patched.push({ url, body: JSON.parse(String(config.data)) });
      return { status: 200, statusText: '', headers: {}, config, data: { success: true, data: {} } };
    }
    asked.push({ url, params });
    let data: unknown;
    if (url === '/students/bus-choices') {
      data = { items: busRoutes };
    } else if (url === '/students/capacity') {
      data = {
        academicYear: { id: 'y', name: '2026-2027' },
        totals: { students: 600, newAdmissions: 40, inactive: 3 },
      };
    } else if (url === '/academics/structure') {
      data = structure;
    } else if (url === '/students') {
      const page = Number(params.page);
      data = {
        items: [
          page === 1
            ? { ...row('1', 'Asha Verma'), ...(lacking.length > 0 ? { missingCount: lacking.length } : {}) }
            : row('2', 'Rohit Jain'),
        ],
        page,
        total: 2,
        totalPages: 2,
      };
    } else if (url === '/students/1') {
      data = {
        ...detail,
        bus: ridingNow,
        missing: lacking,
        ...(withoutBasics ? { gender: null, dateOfBirth: null, guardians: [] } : {}),
      };
    } else if (url === '/students/settings') {
      data = { fields: {}, customFields: [], steps: [], placements: [] };
    } else if (url === '/students/1/profile') {
      data = {
        photo: false,
        documents: [{ file: {} }],
        details: [{ done: true }, { done: false }],
      };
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

async function show(page: React.ReactElement) {
  client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  await act(async () => {
    tree = ReactTestRenderer.create(
      <QueryClientProvider client={client}>{page}</QueryClientProvider>,
    );
  });
  await settle();
}

const words = () =>
  tree.root
    .findAllByType(Text)
    .map(node => [node.props.children].flat().join(''))
    .join('\n');

const press = async (label: string) => {
  const target = tree.root.find(
    node =>
      node.props.accessibilityLabel === label &&
      typeof node.props.onPress === 'function',
  );
  await act(async () => target.props.onPress());
  await settle();
};

beforeEach(async () => {
  asked.length = 0;
  patched.length = 0;
  busRoutes = [];
  ridingNow = null;
  lacking = [];
  withoutBasics = false;
  posted.length = 0;
  mockNavigate.mockClear();
  serve();
  await tokenStorage.writeTokens('access', 'refresh');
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

describe('rules', () => {
  it('names a section only when the class has more than one', () => {
    expect(classLabel('Class 5', 'A', 2)).toBe('Class 5A');
    expect(classLabel('Class 6', 'A', 1)).toBe('Class 6');
    expect(classLabel('Nursery', 'B', 2)).toBe('Nursery - B');
    expect(classLabel(null, null, 0)).toBe('No class');
  });

  it('asks the list the way the website does', () => {
    expect(listParams('active', '  ', null, 1)).toEqual({ page: 1, limit: 30 });
    expect(listParams('new', 'ash', 'c5', 2)).toEqual({
      q: 'ash',
      classId: 'c5',
      admitted: 'year',
      page: 2,
      limit: 30,
    });
    // The inactive list takes a search and a page only.
    expect(listParams('inactive', 'ash', 'c5', 1)).toEqual({
      q: 'ash',
      page: 1,
      limit: 30,
    });
  });

  it('counts the profile as the website does (the photo is one paper)', () => {
    expect(
      profilePercent({
        photo: false,
        documents: [{ file: {} }],
        details: [{ done: true }, { done: false }],
      }),
    ).toBe(50);
  });

  it('reads students again when students or classes change', () => {
    expect(staleForAreas(['students'])).toContain('students');
    expect(staleForAreas(['academics'])).toContain('students');
  });
});

describe('the list', () => {
  it('shows the students and the counts, and the next page on asking', async () => {
    await show(<StudentsScreen tab />);
    expect(words()).toContain('600 active');
    expect(words()).toContain('Asha Verma');
    expect(words()).toContain('Class 5A · ADM-1 · Form F-77');
    expect(words()).not.toContain('ADM-2 · Form');
    expect(words()).not.toContain('Rohit Jain');

    await press('Show more');
    expect(words()).toContain('Rohit Jain');
    expect(words()).toContain('Asha Verma');
  });

  it('searches and filters by class on the server', async () => {
    await show(<StudentsScreen tab />);
    await press('Class 6');
    expect(asked.at(-1)).toEqual({
      url: '/students',
      params: { classId: 'c6', page: 1, limit: 30 },
    });

    const box = tree.root.findByType(TextInput);
    await act(async () => box.props.onChangeText('roh'));
    await act(async () => {
      await new Promise<void>(resolve => setTimeout(resolve, 450));
    });
    await settle();
    expect(asked.at(-1)?.params).toEqual({
      q: 'roh',
      classId: 'c6',
      page: 1,
      limit: 30,
    });
  });

  it('opens a student', async () => {
    await show(<StudentsScreen tab />);
    const asha = tree.root
      .findAllByType(ListRow)
      .find(node => node.props.title === 'Asha Verma');
    await act(async () => asha?.props.onPress());
    expect(mockNavigate).toHaveBeenCalledWith('Student', { id: '1' });
  });
});

describe('a student who lacks details (a bulk upload brings them so)', () => {
  it('marks the student in the list with how many details are to fill in', async () => {
    lacking = ['Gender', 'Date of birth', "Parent's name"];
    await show(<StudentsScreen tab />);
    expect(words()).toContain('3 to fill in');
  });

  it('lists on the student page what is missing, shows no empty birthday, and opens Fill in', async () => {
    lacking = ['Gender', 'Date of birth', "Parent's name"];
    withoutBasics = true;
    const fill = jest.fn();
    await show(<StudentDetailScreen id="1" onBack={jest.fn()} onFillIn={fill} />);
    const text = words();
    expect(text).toContain('3 details to fill in');
    expect(text).toContain("Parent's name");
    expect(text).not.toContain('Invalid');
    await press('Fill in');
    expect(fill).toHaveBeenCalled();
  });

  it('shows no card for a student who lacks nothing', async () => {
    await show(<StudentDetailScreen id="1" onBack={jest.fn()} onFillIn={jest.fn()} />);
    expect(words()).not.toContain('to fill in');
  });

  it('Fill in asks only for what is missing and adds the parent', async () => {
    lacking = ['Gender', "Parent's name"];
    withoutBasics = true;
    await show(<FillInScreen id="1" onBack={jest.fn()} />);
    const text = words();
    expect(text).toContain('Gender');
    expect(text).toContain("Parent's name");
    expect(text).not.toContain('PIN code');
    const name = tree.root.find(n => n.props.label === "Parent's name" && typeof n.props.onChangeText === 'function');
    await act(async () => name.props.onChangeText('Sita Verma'));
    await press('Save');
    expect(posted).toEqual([{ url: '/students/1/guardians', body: { name: 'Sita Verma', relation: 'Father' } }]);
    expect(patched).toEqual([]);
  });

  it('Fill in says what is wrong and sends nothing', async () => {
    lacking = ["Parent's name", "Parent's mobile number"];
    withoutBasics = true;
    await show(<FillInScreen id="1" onBack={jest.fn()} />);
    const mobile = tree.root.find(n => n.props.label === "Parent's mobile number" && typeof n.props.onChangeText === 'function');
    await act(async () => mobile.props.onChangeText('12345'));
    await press('Save');
    expect(words()).toContain('Enter the name');
    expect(posted).toEqual([]);
  });
});

describe('one student', () => {
  it('shows the record the website holds', async () => {
    await show(<StudentDetailScreen id="1" onBack={jest.fn()} />);
    const text = words();
    expect(text).toContain('Asha Verma');
    expect(text).toContain('Priya Verma (Mother)');
    expect(text).toContain('9876543210');
    expect(text).toContain('9 Apr 2016');
    expect(text).toContain('12 Park Road, Indore, Madhya Pradesh, 452001');
    expect(text).toContain('50%');
    // A class with one section is named without it, here too.
    expect(text).toContain('Class 6 · Roll 4');
  });

  it('has an Attendance button that opens the child session with the name', async () => {
    const open = jest.fn();
    await show(<StudentDetailScreen id="1" onBack={jest.fn()} onAttendance={open} />);
    await press('Attendance');
    expect(open).toHaveBeenCalledWith('Asha Verma');
  });

  it('has no School bus card while the school has no route and the child has no bus', async () => {
    await show(<StudentDetailScreen id="1" onBack={jest.fn()} />);
    expect(words()).not.toContain('School bus needed');
  });

  it('gives a student a bus: the route is chosen, its stops are shown, Save bus sends the route only; and takes it off', async () => {
    busRoutes = [
      { id: 'r1', name: 'Arera Colony to School', vehicle: 'BUS 1', stops: ['Arera Colony', 'Shahpura'] },
      { id: 'r2', name: 'Kolar Road to School', vehicle: null, stops: [] },
    ];
    await show(<StudentDetailScreen id="1" onBack={jest.fn()} />);
    expect(words()).toContain('School bus needed');
    expect(words()).not.toContain('Save bus');
    const toggle = () => tree.root.find(n => n.props.accessibilityLabel === 'School bus needed' && typeof n.props.onValueChange === 'function');
    await act(async () => toggle().props.onValueChange(true));
    await press('Route *');
    await press('Arera Colony to School · BUS 1');
    expect(words()).toContain('1. Arera Colony');
    expect(words()).toContain('2. Shahpura');
    await press('Save bus');
    expect(patched).toEqual([{ url: '/students/1', body: { busRouteId: 'r1' } }]);

    // A child who rides: the card starts on their route; switching off and saving takes them off.
    await act(async () => tree.unmount());
    client.clear();
    patched.length = 0;
    ridingNow = { routeId: 'r1', routeName: 'Arera Colony to School', stop: '', vehicle: 'BUS 1' };
    await show(<StudentDetailScreen id="1" onBack={jest.fn()} />);
    expect(words()).toContain('2. Shahpura');
    expect(words()).not.toContain('Save bus');
    await act(async () => toggle().props.onValueChange(false));
    await press('Save bus');
    expect(patched).toEqual([{ url: '/students/1', body: { busRouteId: null, busStop: null } }]);
  });
});
