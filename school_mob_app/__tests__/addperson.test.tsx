/** Add a teacher, a staff member or anyone else who came (2026-12-08): the name and the mobile number, what for, as many as come. */
import React from 'react';
import { Alert, Text } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { authedApi } from '@/core/network/apiClient';
import { useSession } from '@/core/session/sessionStore';
import type { AuthUser } from '@/core/session/types';
import { AddPersonScreen } from '@/features/inquiries/ui/AddPersonScreen';
import {
  checkPerson,
  emptyPerson,
  personInput,
} from '@/features/inquiries/model';
import { pick } from '@react-native-documents/picker';

let tree: ReactTestRenderer.ReactTestRenderer;
let client: QueryClient;
let posted: { url: string; body: Record<string, unknown> }[] = [];
let uploaded: { url: string; form: unknown }[] = [];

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
const box = (label: string) =>
  tree.root.find(
    n =>
      n.props.accessibilityLabel === label &&
      typeof n.props.onChangeText === 'function',
  );
const typeIn = async (label: string, text: string) => {
  await act(async () => box(label).props.onChangeText(text));
};
const press = async (label: string) => {
  const all = tree.root.findAll(
    n =>
      n.props.accessibilityLabel === label &&
      typeof n.props.onPress === 'function',
  );
  await act(async () => all[all.length - 1].props.onPress());
};

async function open(kind: 'teacher' | 'staff' | 'other') {
  client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  await act(async () => {
    tree = ReactTestRenderer.create(
      <QueryClientProvider client={client}>
        <AddPersonScreen kind={kind} onBack={jest.fn()} />
      </QueryClientProvider>,
    );
  });
  await settle();
}

beforeEach(() => {
  posted = [];
  uploaded = [];
  (pick as jest.Mock).mockReset();
  authedApi.defaults.adapter = async config => {
    if (String(config.method) === 'put') {
      uploaded.push({ url: String(config.url), form: config.data });
      return {
        status: 200,
        statusText: '',
        headers: {},
        config,
        data: { success: true, data: {} },
      };
    }
    const body = JSON.parse(String(config.data));
    posted.push({ url: String(config.url), body });
    const data = { id: `p${posted.length}`, name: body.name };
    return {
      status: 200,
      statusText: '',
      headers: {},
      config,
      data: { success: true, data },
    };
  };
  useSession.setState({
    user: {
      id: 'me',
      name: 'Priya',
      role: 'receptionist',
      tenantId: 's1',
    } as AuthUser,
  });
});

afterEach(async () => {
  await act(async () => tree?.unmount());
  client?.clear();
});

describe('the rules', () => {
  it('needs only the name and a 10-digit mobile', () => {
    expect(checkPerson(emptyPerson())).toEqual({
      name: 'Write the name',
      mobile: 'Enter a 10-digit mobile number starting with 6, 7, 8 or 9',
    });
    expect(
      checkPerson({ ...emptyPerson(), name: 'A', mobile: '9876543210' }),
    ).toEqual({});
  });

  it('sends the kind and leaves empty boxes out', () => {
    expect(
      personInput('staff', {
        ...emptyPerson(),
        name: ' Ramesh ',
        mobile: '9876543210',
        wants: 'Driver',
      }),
    ).toEqual({
      kind: 'staff',
      name: 'Ramesh',
      mobile: '9876543210',
      wants: 'Driver',
    });
  });
});

describe('the screen', () => {
  it('asks the subject of a teacher, saves one and offers the next', async () => {
    await open('teacher');
    expect(words()).toContain('Teacher inquiry');
    await typeIn('Name *', 'Kavita Rao');
    await typeIn('Mobile number *', '98765-00011');
    await typeIn('Subject', 'Mathematics');
    await press('Save');
    await settle();
    expect(posted).toEqual([
      {
        url: '/inquiries/people',
        body: {
          kind: 'teacher',
          name: 'Kavita Rao',
          mobile: '9876500011',
          wants: 'Mathematics',
        },
      },
    ]);
    expect(words()).toContain('Kavita Rao is saved');
    await press('Add another');
    expect(box('Name *').props.value).toBe('');
  });

  it('sends nothing while the name or the mobile number is missing', async () => {
    await open('other');
    await press('Save');
    await settle();
    expect(posted).toHaveLength(0);
    expect(words()).toContain('Write the name');
  });

  it('a resume chosen from the phone (optional) is sent once the person is saved', async () => {
    (pick as jest.Mock).mockResolvedValueOnce([
      {
        uri: 'content://cv',
        name: 'kavita cv.pdf',
        type: 'application/pdf',
        size: 20480,
      },
    ]);
    await open('teacher');
    await press('Choose resume');
    await settle();
    expect(words()).toContain('kavita cv.pdf');
    expect(words()).toContain('20 KB');
    await typeIn('Name *', 'Kavita Rao');
    await typeIn('Mobile number *', '9876500011');
    // Asked first (2026-12-08): a resume given is changed only with the school admin's leave.
    const sure = jest
      .spyOn(Alert, 'alert')
      .mockImplementation((_t, _m, buttons) => {
        buttons?.find(b => b.text === 'Yes, upload')?.onPress?.();
      });
    await press('Save');
    await settle();
    expect(sure).toHaveBeenCalledWith(
      'Are you sure?',
      expect.stringContaining('the resume'),
      expect.anything(),
    );
    expect(posted).toHaveLength(1);
    expect(uploaded.map(u => u.url)).toEqual(['/inquiries/people/p1/resume']);
    expect(uploaded[0].form).toBeInstanceOf(FormData);
  });

  it('a picture or a PDF over 10 MB is refused at once; closing the files sends nothing', async () => {
    (pick as jest.Mock)
      .mockResolvedValueOnce([
        {
          uri: 'content://p',
          name: 'photo.jpg',
          type: 'image/jpeg',
          size: 1000,
        },
      ])
      .mockResolvedValueOnce([
        {
          uri: 'content://big',
          name: 'big.pdf',
          type: 'application/pdf',
          size: 11 * 1024 * 1024,
        },
      ])
      .mockRejectedValueOnce({ code: 'OPERATION_CANCELED' });
    await open('staff');
    await press('Choose resume');
    await settle();
    expect(words()).toContain('The resume must be a PDF or Word file.');
    await press('Choose resume');
    await settle();
    expect(words()).toContain(
      'The resume is bigger than 10 MB. Choose a smaller file.',
    );
    await press('Choose resume');
    await settle();
    await typeIn('Name *', 'Ramesh Lal');
    await typeIn('Mobile number *', '9876500012');
    await press('Save');
    await settle();
    expect(posted).toHaveLength(1);
    expect(uploaded).toHaveLength(0);
  });
});
