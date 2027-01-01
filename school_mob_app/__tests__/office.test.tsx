/** My letters opens the letter in full, My documents shows what is given and takes a photo, and a class teacher answers a parent's leave. */
import React from 'react';
import { Alert, Text } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { launchImageLibrary } from 'react-native-image-picker';
import { authedApi } from '@/core/network/apiClient';
import { useSession } from '@/core/session/sessionStore';
import type { AuthUser } from '@/core/session/types';
import { LetterScreen } from '@/features/office/ui/LetterScreen';
import { MyDocumentsScreen } from '@/features/office/ui/MyDocumentsScreen';
import { PAGES } from '@/features/pages/registry';
import { PageViewScreen } from '@/features/pages/ui/PageViewScreen';

const mockNavigate = jest.fn();
jest.mock('@/navigation/routes', () => ({
  useRootNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn() }),
}));

const letter = {
  id: 'l1',
  kind: 'joining',
  number: 'JL-2026-001',
  issuedOn: '2026-12-01',
  body: 'We are pleased to appoint you as PGT Maths.',
  person: { name: 'Meena Rao' },
  status: 'valid',
  school: {
    name: 'Sunrise School',
    address: 'Main Road, Indore',
    phone: '9876543210',
    email: 'office@sunrise.test',
    board: 'CBSE',
    affiliationNumber: '1030',
  },
  principalName: 'Dr Verma',
};

const newDocuments = () => [
  {
    key: 'aadhaarCard',
    label: 'Aadhaar card',
    file: {
      name: 'Aadhaar card Meena Rao.jpg',
      size: 1000,
      contentType: 'image/jpeg',
      uploadedAt: '2026-12-02T05:00:00.000Z',
    },
  },
  { key: 'panCard', label: 'PAN card', file: null },
];
const newLeaves = () => [
  {
    id: 'sl1',
    student: { name: 'Riya Sharma', admissionNumber: 'A1' },
    label: 'Class 5',
    fromDate: '2026-12-08',
    toDate: '2026-12-08',
    days: 1,
    reason: 'Fever',
    appliedBy: 'Mr Sharma (Father)',
    status: 'pending',
    note: null,
    canDecide: true,
  },
];

let documents = newDocuments();
let leaves = newLeaves();
const asked: {
  method: string;
  url: string;
  body: unknown;
  params?: unknown;
}[] = [];
let requestTarget: string | undefined;
let answer = 'Approve';

function serve() {
  authedApi.defaults.adapter = async config => {
    const url = String(config.url);
    const method = String(config.method);
    asked.push({
      method,
      url,
      params: config.params,
      body:
        config.data && !(config.data instanceof FormData)
          ? JSON.parse(String(config.data))
          : config.data,
    });
    let data: unknown = { items: [] };
    if (url === '/letters/me/l1') {
      data = letter;
    } else if (url === '/profile/documents') {
      data = { documents, requestTarget };
    } else if (url.endsWith('/documents/panCard') && method === 'put') {
      documents = documents.map(d =>
        d.key === 'panCard'
          ? {
              ...d,
              file: {
                name: 'PAN card Meena Rao.jpg',
                size: 900,
                contentType: 'image/jpeg',
                uploadedAt: '2026-12-06T05:00:00.000Z',
              },
            }
          : d,
      );
      data = { documents, uploaded: 'PAN card' };
    } else if (url === '/staff/teachers') {
      data = {
        items: [
          {
            id: 't1',
            name: 'Meena Rao',
            designation: 'PGT',
            employeeCode: 'T1',
            mobile: '9876500001',
            login: null,
          },
        ],
      };
    } else if (url === '/staff/teachers/summary') {
      data = { teaching: 1, classTeachers: 0, withoutClasses: 1, left: 0 };
    } else if (url === '/staff/teachers/t1/documents') {
      data = { documents };
    } else if (url === '/classroom/leaves') {
      data = { items: leaves };
    } else if (url === '/attendance/leaves/waiting') {
      data = {
        students: { new: leaves.length, late: 0 },
        teachers: null,
        staff: null,
      };
    } else if (url.endsWith('/decide')) {
      leaves = [];
      data = { id: 'sl1' };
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
const pressText = async (text: string) => {
  const target = tree.root
    .findAll(
      n =>
        typeof n.props.onPress === 'function' &&
        n
          .findAllByType(Text)
          .some(t => [t.props.children].flat().join('') === text),
    )
    .at(-1);
  if (!target) {
    throw new Error(`no button with "${text}"`);
  }
  await act(async () => target.props.onPress());
  await settle();
};

async function mount(node: React.ReactElement) {
  client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  await act(async () => {
    tree = ReactTestRenderer.create(
      <QueryClientProvider client={client}>{node}</QueryClientProvider>,
    );
  });
  await settle();
}

beforeEach(() => {
  documents = newDocuments();
  leaves = newLeaves();
  asked.length = 0;
  answer = 'Approve';
  requestTarget = undefined;
  mockNavigate.mockClear();
  jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => {
    buttons?.find(b => b.text === answer)?.onPress?.();
  });
  serve();
  useSession.setState({
    user: {
      id: 'u',
      name: 'Meena',
      role: 'teacher',
      tenantId: 's1',
    } as AuthUser,
  });
});

afterEach(async () => {
  await act(async () => tree?.unmount());
  client?.clear();
});

describe('My letters', () => {
  it('a letter row opens the letter', async () => {
    serve();
    const base = authedApi.defaults.adapter as (c: unknown) => Promise<unknown>;
    authedApi.defaults.adapter = async config => {
      if (String((config as { url: string }).url) === '/letters/me') {
        return {
          status: 200,
          statusText: '',
          headers: {},
          config,
          data: {
            success: true,
            data: {
              items: [
                {
                  id: 'l1',
                  kind: 'joining',
                  number: 'JL-2026-001',
                  issuedOn: '2026-12-01',
                },
              ],
            },
          },
        };
      }
      return base(config) as never;
    };
    await mount(<PageViewScreen title="My letters" />);
    expect(words()).toContain('Joining letter');
    await pressText('Joining letter');
    expect(mockNavigate).toHaveBeenCalledWith('Letter', { id: 'l1' });
  });

  it('shows the letter as the school wrote it, with the school header and who signs', async () => {
    await mount(<LetterScreen id="l1" onBack={() => undefined} />);
    const text = words();
    expect(text).toContain('Sunrise School');
    expect(text).toContain('Main Road, Indore');
    expect(text).toContain('CBSE Affiliation 1030');
    expect(text).toContain('JL-2026-001');
    expect(text).toContain('JOINING LETTER');
    expect(text).toContain('We are pleased to appoint you as PGT Maths.');
    expect(text).toContain('Signature of Meena Rao');
    expect(text).toContain('Principal: Dr Verma');
  });
});

describe('My documents', () => {
  it('shows which papers are given, including those the school uploaded', async () => {
    await mount(<MyDocumentsScreen onBack={() => undefined} />);
    const text = words();
    expect(text).toContain('Aadhaar card');
    expect(text).toContain('Aadhaar card Meena Rao.jpg');
    expect(text).toContain('Given');
    expect(text).toContain('PAN card');
    expect(text).toContain('Not given yet');
  });

  it('adds a photo of a paper that is not given: it goes to the server as the document', async () => {
    (launchImageLibrary as jest.Mock).mockResolvedValue({
      assets: [
        {
          uri: 'file:///pan.jpg',
          fileName: 'pan.jpg',
          type: 'image/jpeg',
          fileSize: 90_000,
        },
      ],
    });
    await mount(<MyDocumentsScreen onBack={() => undefined} />);
    await pressText('PAN card');
    // "Are you sure?" first (2026-12-08): Check again sends nothing.
    answer = 'Check again';
    await pressText('Choose from photos');
    expect(Alert.alert).toHaveBeenLastCalledWith(
      'Are you sure?',
      expect.stringContaining(
        "cannot be changed or deleted without the school admin's permission",
      ),
      expect.anything(),
    );
    expect(asked.find(a => a.method === 'put')).toBeUndefined();
    answer = 'Yes, upload';
    await pressText('Choose from photos');
    const put = asked.find(a => a.method === 'put');
    expect(put?.url).toBe('/profile/documents/panCard');
    expect(put?.params).toBeUndefined();
    expect(put?.body).toBeInstanceOf(FormData);
    expect(words()).toContain('PAN card Meena Rao.jpg');
  });

  it('a paper given has its back side below, optional; its photo goes with side=back', async () => {
    (launchImageLibrary as jest.Mock).mockResolvedValue({
      assets: [
        {
          uri: 'file:///back.jpg',
          fileName: 'back.jpg',
          type: 'image/jpeg',
          fileSize: 90_000,
        },
      ],
    });
    answer = 'Yes, upload';
    await mount(<MyDocumentsScreen onBack={() => undefined} />);
    expect(words()).toContain('Aadhaar card (back side)');
    expect(words()).toContain('Optional');
    // No back row for a paper not given.
    expect(words()).not.toContain('PAN card (back side)');
    await pressText('Aadhaar card (back side)');
    await pressText('Choose from photos');
    const put = asked.find(a => a.method === 'put');
    expect(put?.url).toBe('/profile/documents/aadhaarCard');
    expect(put?.params).toEqual({ side: 'back' });
  });

  it('a paper given is locked: Request to change in place of a new photo, and the request goes to the admin with the reason', async () => {
    requestTarget = 't1';
    await mount(<MyDocumentsScreen onBack={() => undefined} />);
    await pressText('Aadhaar card');
    expect(words()).not.toContain('Choose a new photo');
    await pressText('Request to change');
    expect(words()).toContain('Send request to admin');
    const reason = tree.root.find(
      n => n.props.accessibilityLabel === 'Reason' && !!n.props.onChangeText,
    );
    await act(async () => reason.props.onChangeText('Old photo is blurred'));
    await pressText('Send request');
    const post = asked.find(a => a.method === 'post' && a.url === '/requests');
    expect(post?.body).toEqual({
      kind: 'person_document',
      targetId: 't1',
      part: 'aadhaarCard',
      reason: 'Old photo is blurred',
    });
    // The paper not given yet stays free to give.
    await pressText('PAN card');
    expect(words()).toContain('Choose from photos');
  });

  it('refuses a photo over 2 MB before sending it', async () => {
    (launchImageLibrary as jest.Mock).mockResolvedValue({
      assets: [
        {
          uri: 'file:///big.jpg',
          fileName: 'big.jpg',
          type: 'image/jpeg',
          fileSize: 3 * 1024 * 1024,
        },
      ],
    });
    await mount(<MyDocumentsScreen onBack={() => undefined} />);
    await pressText('PAN card');
    await pressText('Choose from photos');
    expect(asked.find(a => a.method === 'put')).toBeUndefined();
  });
});

describe('Student leave', () => {
  it('a waiting leave the person may answer has Approve and Decline; approving asks first, then answers', async () => {
    await mount(<PageViewScreen title="Student leave" />);
    expect(words()).toContain('Riya Sharma');
    await pressText('Approve');
    expect(words()).toContain('Approve the leave of Riya Sharma?');
    expect(asked.find(a => a.url.endsWith('/decide'))).toBeUndefined();
    await pressText('Approve');
    const call = asked.find(a => a.url.endsWith('/decide'));
    expect(call?.url).toBe('/classroom/leaves/sl1/decide');
    expect(call?.body).toEqual({ status: 'approved', note: null });
    expect(words()).toContain('No new request.');
  });

  it('Decline sends declined with the reason, and Cancel in the window sends nothing', async () => {
    await mount(<PageViewScreen title="Student leave" />);
    await pressText('Decline');
    await pressText('Cancel');
    expect(asked.find(a => a.url.endsWith('/decide'))).toBeUndefined();
    await pressText('Decline');
    const reason = tree.root.find(
      n =>
        n.props.accessibilityLabel === 'Your reason (optional)' &&
        !!n.props.onChangeText,
    );
    await act(async () => reason.props.onChangeText('Exams that day'));
    await pressText('Decline');
    expect(asked.find(a => a.url.endsWith('/decide'))?.body).toEqual({
      status: 'declined',
      note: 'Exams that day',
    });
  });

  it('a leave the person may not answer has no buttons', async () => {
    leaves = [{ ...leaves[0], canDecide: false }];
    await mount(<PageViewScreen title="Student leave" />);
    expect(words()).toContain('Riya Sharma');
    expect(
      tree.root.findAll(
        n =>
          typeof n.props.onPress === 'function' &&
          n.findAllByType(Text).some(t => t.props.children === 'Approve'),
      ),
    ).toHaveLength(0);
  });
});

describe("The school adds a teacher's documents", () => {
  const asAdmin = () =>
    useSession.setState({
      user: {
        id: 'a',
        name: 'Anuj',
        role: 'receptionist',
        tenantId: 's1',
        permissions: ['teachers.view', 'teachers.add'],
      } as AuthUser,
    });

  it("a teacher row has a Documents button for someone who may add them, which opens that teacher's papers", async () => {
    asAdmin();
    await mount(<PageViewScreen title="Teachers" />);
    await pressText('Meena Rao');
    await pressText('Documents');
    expect(mockNavigate).toHaveBeenCalledWith('PersonDocuments', {
      base: '/staff/teachers/t1/documents',
      files: undefined,
      name: 'Meena Rao',
    });
  });

  it('someone who may only look has no Documents button', async () => {
    useSession.setState({
      user: {
        id: 'a',
        name: 'Anuj',
        role: 'receptionist',
        tenantId: 's1',
        permissions: ['teachers.view'],
      } as AuthUser,
    });
    await mount(<PageViewScreen title="Teachers" />);
    await pressText('Meena Rao');
    expect(
      tree.root.findAll(
        n =>
          typeof n.props.onPress === 'function' &&
          n.findAllByType(Text).some(t => t.props.children === 'Documents'),
      ),
    ).toHaveLength(0);
  });

  it('uploads a photo to that teacher, not to the signed-in person', async () => {
    asAdmin();
    (launchImageLibrary as jest.Mock).mockResolvedValue({
      assets: [
        {
          uri: 'file:///pan.jpg',
          fileName: 'pan.jpg',
          type: 'image/jpeg',
          fileSize: 90_000,
        },
      ],
    });
    await mount(
      <MyDocumentsScreen
        base="/staff/teachers/t1/documents"
        person="Meena Rao"
        onBack={() => undefined}
      />,
    );
    expect(words()).toContain('Meena Rao sees it in My documents');
    answer = 'Yes, upload';
    await pressText('PAN card');
    await pressText('Choose from photos');
    const put = asked.find(a => a.method === 'put');
    expect(put?.url).toBe('/staff/teachers/t1/documents/panCard');
  });
});

it('has no page of its own for My documents any more', () => {
  expect(PAGES['My documents']).toBeUndefined();
});
