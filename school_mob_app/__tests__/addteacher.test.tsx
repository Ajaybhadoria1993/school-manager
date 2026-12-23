/** Add teacher on the phone: the school's rules make the steps, Next refuses wrong boxes, one request adds the teacher. */
import React from 'react';
import { Text } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { authedApi } from '@/core/network/apiClient';
import { useSession } from '@/core/session/sessionStore';
import type { AuthUser } from '@/core/session/types';
import { AddTeacherScreen } from '@/features/teachers/add/ui/AddTeacherScreen';
import { check, emptyTeacher, nationalNumber, stepsFor, toInput, type TeacherSettings } from '@/features/teachers/add/model';

let settings: TeacherSettings;
let tree: ReactTestRenderer.ReactTestRenderer;
let client: QueryClient;
let posted: { url: string; body: Record<string, unknown> }[] = [];
let refuse: { message: string; details: object[] } | null = null;
const back = jest.fn();

const settle = async () => {
  for (let i = 0; i < 6; i += 1) {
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
const typeIn = async (label: string, text: string) => {
  const box = tree.root.find(n => n.props.accessibilityLabel === label && typeof n.props.onChangeText === 'function');
  await act(async () => box.props.onChangeText(text));
};
const press = async (label: string) => {
  const button = tree.root.find(n => n.props.accessibilityLabel === label && typeof n.props.onPress === 'function');
  await act(async () => button.props.onPress());
};
const pick = async (label: string, option: string) => {
  await press(label);
  const lines = tree.root.findAll(n => n.props.accessibilityLabel === option && typeof n.props.onPress === 'function');
  await act(async () => lines[lines.length - 1].props.onPress());
};

async function open() {
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  await act(async () => {
    tree = ReactTestRenderer.create(
      <QueryClientProvider client={client}>
        <AddTeacherScreen onBack={back} />
      </QueryClientProvider>,
    );
  });
  await settle();
}

beforeEach(() => {
  settings = { fields: { designation: 'required', qualification: 'hidden' }, customFields: [] };
  posted = [];
  refuse = null;
  back.mockClear();
  authedApi.defaults.adapter = async config => {
    const url = String(config.url);
    let data: unknown = null;
    if (String(config.method) === 'get') {
      data = url === '/staff/teachers/settings' ? settings : { items: [{ id: 'sub1', name: 'Maths' }, { id: 'sub2', name: 'English' }] };
    } else {
      posted.push({ url, body: JSON.parse(String(config.data)) });
      if (refuse) {
        const failure = refuse;
        throw Object.assign(new Error('refused'), {
          isAxiosError: true,
          config,
          response: { status: 400, data: { success: false, ...failure }, headers: {}, config },
        });
      }
      data = { id: 't1', name: 'Meena Singh', invite: { email: 'meena@school.test' } };
    }
    return { status: 200, statusText: '', headers: {}, config, data: { success: true, data } };
  };
  useSession.setState({ user: { id: 'me', name: 'Sunita', role: 'receptionist', tenantId: 's1' } as AuthUser });
});

afterEach(async () => {
  await act(async () => tree?.unmount());
  client?.clear();
});

describe('the rules', () => {
  it('leaves the Job step out when the school asks nothing in it', () => {
    expect(stepsFor(settings).map(s => s.key)).toEqual(['personal', 'job', 'teaching']);
    const none: TeacherSettings = { fields: Object.fromEntries(['employeeCode', 'designation', 'qualification', 'employmentType', 'joiningDate', 'experienceYears'].map(k => [k, 'hidden'])) as TeacherSettings['fields'], customFields: [] };
    expect(stepsFor(none).map(s => s.key)).toEqual(['personal', 'teaching']);
  });

  it('says what is wrong in the server’s words and takes +91 and 0 off a number', () => {
    expect(nationalNumber('+91 98765 00001')).toBe('9876500001');
    expect(nationalNumber('09876500001')).toBe('9876500001');
    const wrong = check(emptyTeacher(), settings);
    expect(wrong.name).toBe("Enter the teacher's name");
    expect(wrong.gender).toBeUndefined();
    expect(wrong.mobile).toBeUndefined();
    expect(check({ ...emptyTeacher(), mobile: '123' }, settings).mobile).toBe('Enter a 10-digit mobile number starting with 6, 7, 8 or 9');
    expect(wrong.email).toBe('Enter the email: the login invitation is sent to it');
    expect(wrong.designation).toBe('Enter the designation');
    expect(wrong.qualification).toBeUndefined();
  });

  it('sends empty boxes as null and the days off as numbers', () => {
    const v = { ...emptyTeacher(), name: ' Meena Singh ', gender: 'Female', mobile: '09876500001', email: 'meena@school.test', offDays: ['6', '7'], subjectIds: ['sub1'] };
    expect(toInput(v, settings)).toMatchObject({ name: 'Meena Singh', mobile: '9876500001', dateOfBirth: null, offDays: [6, 7], subjectIds: ['sub1'], giveLogin: true, address: { line1: null } });
  });
});

describe('AddTeacherScreen', () => {
  it('goes through the three steps and adds the teacher with a login invitation', async () => {
    await open();
    await typeIn('Name *', 'Meena Singh');
    await pick('Gender', 'Female');
    await typeIn('Mobile number', '9876500001');
    await typeIn('Email', 'meena@school.test');
    await press('Next');
    await typeIn('Designation *', 'PGT');
    await press('Next');
    await press('Maths');
    await press('Sat');
    await press('Add teacher');
    await settle();
    const sent = posted.find(p => p.url === '/staff/teachers')!;
    expect(sent.body).toMatchObject({ name: 'Meena Singh', gender: 'Female', mobile: '9876500001', email: 'meena@school.test', designation: 'PGT', subjectIds: ['sub1'], offDays: [6], giveLogin: true });
    expect(words()).toContain('Meena Singh is added');
    expect(words()).toContain('meena@school.test');
  });

  it('Next stays on the step and says what is wrong', async () => {
    await open();
    await press('Next');
    expect(words()).toContain("Enter the teacher's name");
    expect(words()).not.toContain('Choose the gender');
    expect(posted).toEqual([]);
  });

  it('shows the server’s refusal under its box and opens that step', async () => {
    await open();
    await typeIn('Name *', 'Meena Singh');
    await pick('Gender', 'Female');
    await typeIn('Mobile number', '9876500001');
    await typeIn('Email', 'meena@school.test');
    await press('Next');
    await typeIn('Designation *', 'PGT');
    await press('Next');
    refuse = { message: 'Invalid request data', details: [{ path: 'mobile', message: 'This mobile number is already used by another teacher' }] };
    await press('Add teacher');
    await settle();
    expect(words()).toContain('This mobile number is already used by another teacher');
    expect(words()).toContain('Name *');
  });
});
