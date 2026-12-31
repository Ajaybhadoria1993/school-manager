/** The receptionist's inquiries on the phone as on the website (2026-12-12): call, follow up, change, resume, admit; any days. */
import React from 'react';
import { Linking, Text } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { authedApi } from '@/core/network/apiClient';
import { useSession } from '@/core/session/sessionStore';
import type { AuthUser } from '@/core/session/types';
import { todayInIndia } from '@/core/utils/dates';
import { PageViewScreen } from '@/features/pages/ui/PageViewScreen';
import { emptyValues, valuesFromInquiry } from '@/features/students/admit/model';
import { AddInquiryScreen } from '@/features/inquiries/ui/AddInquiryScreen';

const mockNavigate = jest.fn();
jest.mock('@/navigation/routes', () => ({
  useRootNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn() }),
  openRoute: (_: unknown, to: { name: string; params?: object }) =>
    mockNavigate(to.name, to.params),
}));

const ID = 'a'.repeat(24);
const kinds = { student: 1, teacher: 1, staff: 0, other: 0 };
const family = {
  id: ID, number: 'INQ-0001', parentName: 'Rohit Sharma', mobile: '9876500001', childName: 'Aarav Sharma', className: 'Class 2', session: null,
  children: [{ id: 'k1', name: 'Aarav Sharma', className: 'Class 2', admitted: false }],
  sourceLabel: 'Walk-in', status: 'new', statusLabel: 'New', nextFollowUp: null, overdue: false, followUpCount: 0, lastTalk: null,
};
const full = {
  ...family,
  email: null,
  children: [{ id: 'k1', name: 'Aarav Sharma', dob: '2019-05-01', gender: 'male', classId: null, previousSchool: null, admittedStudentId: null }],
  family: null,
  source: 'walk_in',
  notes: 'Wants transport',
};
const teacher = { id: 'b'.repeat(24), kind: 'teacher', name: 'Kavita Rao', mobile: '9876500011', email: null, wants: 'Maths', notes: null, resume: { name: 'cv.pdf' }, createdAt: '2026-12-10T05:00:00Z' };

const asked: { method: string; url: string; params: Record<string, unknown>; body: unknown }[] = [];
let client: QueryClient;
let tree: ReactTestRenderer.ReactTestRenderer;

const settle = async () => {
  for (let i = 0; i < 6; i += 1) {
    await act(async () => {
      await new Promise<void>(resolve => setTimeout(resolve, 0));
    });
  }
};
const words = () => tree.root.findAllByType(Text).map(n => [n.props.children].flat().join('')).join('\n');
const find = (label: string) => tree.root.findAll(n => n.props.accessibilityLabel === label && typeof n.props.onPress === 'function').at(-1);
const press = async (label: string) => {
  const node = find(label);
  expect(node).toBeDefined();
  await act(async () => node?.props.onPress());
  await settle();
};
const type = async (label: string, text: string) => {
  const box = tree.root.findAll(n => n.props.accessibilityLabel === label && typeof n.props.onChangeText === 'function').at(0);
  expect(box).toBeDefined();
  await act(async () => box?.props.onChangeText(text));
};
const openRow = async (title: string) => {
  const row = tree.root.findAll(n => n.props.title === title && typeof n.props.onPress === 'function').at(-1);
  expect(row).toBeDefined();
  await act(async () => row?.props.onPress());
  await settle();
};
const changes = () => asked.filter(a => a.method !== 'get');

async function showInquiries(role: AuthUser['role'] = 'receptionist') {
  useSession.setState({ user: { id: 'me', name: 'Priya', role, tenantId: 's1' } as AuthUser });
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  await act(async () => {
    tree = ReactTestRenderer.create(
      <QueryClientProvider client={client}>
        <PageViewScreen title="Inquiries" />
      </QueryClientProvider>,
    );
  });
  await settle();
}

beforeEach(() => {
  asked.length = 0;
  mockNavigate.mockClear();
  authedApi.defaults.adapter = async config => {
    const url = String(config.url);
    asked.push({ method: String(config.method), url, params: (config.params ?? {}) as Record<string, unknown>, body: config.data ? JSON.parse(String(config.data)) : undefined });
    const data =
      url === '/inquiries'
        ? { items: [family], hasMore: false, counts: { kinds } }
        : url === '/inquiries/people'
        ? { items: [teacher], hasMore: false, counts: kinds }
        : url.endsWith('/resume/share')
        ? { url: 'https://school.example/api/v1/shared/cv' }
        : url === '/requests/mine'
        ? { items: [], pending: 0 }
        : url === `/inquiries/${ID}`
        ? full
        : { classes: [{ id: 'c2', name: 'Class 2' }] };
    return { status: 200, statusText: '', headers: {}, config, data: { success: true, data } };
  };
});
afterEach(async () => {
  await act(async () => tree?.unmount());
  client?.clear();
  jest.restoreAllMocks();
});

describe('a family that asked', () => {
  it('is rung, followed up with the day to ring again, and the closed ones ask no day', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(true as never);
    await showInquiries();
    await openRow('Aarav Sharma');
    await press('Call 9876500001');
    expect(open).toHaveBeenCalledWith('tel:9876500001');
    await press('Add follow-up');
    await press('Save follow-up');
    expect(words()).toContain('Write what was said');
    await type('What was said', 'Will come on Monday');
    await press('Save follow-up');
    expect(changes()).toEqual([expect.objectContaining({ url: `/inquiries/${ID}/follow-ups`, body: { note: 'Will come on Monday', status: 'follow_up' } })]);
  });

  it('is changed on its own screen (2026-12-29: its children are added there): only the boxes that changed are sent', async () => {
    await showInquiries();
    await openRow('Aarav Sharma');
    await press('Change');
    expect(mockNavigate).toHaveBeenCalledWith('AddInquiry', { inquiryId: ID });
    await act(async () => tree.unmount());
    await act(async () => {
      tree = ReactTestRenderer.create(
        <QueryClientProvider client={client}>
          <AddInquiryScreen inquiryId={ID} onBack={jest.fn()} />
        </QueryClientProvider>,
      );
    });
    await settle();
    await type('Note', '');
    await type("Parent's name *", 'Rohit Kumar Sharma');
    await press('Save');
    expect(changes()).toEqual([expect.objectContaining({ method: 'put', url: `/inquiries/${ID}`, body: { parentName: 'Rohit Kumar Sharma', notes: null } })]);
  });

  it('Admit opens Add student for that inquiry', async () => {
    await showInquiries();
    await openRow('Aarav Sharma');
    await press('Admit');
    expect(mockNavigate).toHaveBeenCalledWith('AdmitStudent', { inquiryId: ID, inquiryChildId: 'k1' });
  });

  it('the school admin writes too (2026-12-26): Call, follow-up, change and admit', async () => {
    await showInquiries('school_admin');
    await openRow('Aarav Sharma');
    for (const label of ['Call 9876500001', 'Add follow-up', 'Change', 'Admit']) {
      expect(find(label)).toBeDefined();
    }
  });

  it('the list is of every day until a day is chosen', async () => {
    await showInquiries();
    expect(asked[0].params).not.toHaveProperty('from');
    await press('Today');
    const today = todayInIndia();
    expect(asked.filter(a => a.url === '/inquiries').at(-1)?.params).toMatchObject({ from: today, to: today });
  });
});

describe('a teacher who came', () => {
  it('has the resume opened by a link, and is changed', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(true as never);
    await showInquiries();
    await press('Teacher');
    await openRow('Kavita Rao');
    await press('Open resume');
    expect(open).toHaveBeenCalledWith('https://school.example/api/v1/shared/cv');
    // Whenever it was given (2026-12-29: no lock, no request).
    expect(find('Replace resume')).toBeDefined();
    expect(asked.some(a => a.url === '/requests/mine')).toBe(false);
    await press('Change');
    await type('Subject', 'Physics');
    await press('Save');
    expect(changes().at(-1)).toMatchObject({ method: 'put', url: `/inquiries/people/${teacher.id}`, body: { wants: 'Physics' } });
  });
});

describe('Add student from an inquiry', () => {
  it('starts with the child, the class and the parent who came', () => {
    const v = valuesFromInquiry(
      emptyValues({}),
      {
        id: ID,
        parentName: 'Rohit Sharma',
        mobile: '9876500001',
        email: null,
        children: [{ id: 'k1', name: 'Aarav Kumar Sharma', dob: '2019-05-01', gender: 'male', classId: 'c2', previousSchool: 'Little Star', admittedStudentId: null }],
        family: null,
      },
      [{ id: 'c2', name: 'Class 2', sections: [{ id: 's1', name: 'A' }] }],
    );
    expect(v).toMatchObject({ firstName: 'Aarav Kumar', lastName: 'Sharma', gender: 'Male', dateOfBirth: '2019-05-01', classId: 'c2', sectionId: 's1', previousSchool: { name: 'Little Star' } });
    expect(v.guardians[0]).toMatchObject({ name: 'Rohit Sharma', mobile: '9876500001', relation: 'Father', isPrimary: true });
  });
});
