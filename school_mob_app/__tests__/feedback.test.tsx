/** Feedback (2026-12-18): a teacher picks a child of their class and writes a note; the class teacher also reads every teacher's notes. */
import React from 'react';
import { Text, TextInput } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { authedApi } from '@/core/network/apiClient';
import { useSession } from '@/core/session/sessionStore';
import type { AuthUser } from '@/core/session/types';
import { FeedbackScreen } from '@/features/feedback/ui/FeedbackScreen';
import { FeedbackInboxScreen } from '@/features/feedback/ui/FeedbackInboxScreen';
import { StudentFeedbackScreen } from '@/features/feedback/ui/StudentFeedbackScreen';
import { TeacherHome } from '@/features/home/ui/TeacherHome';
import { menuFor } from '@/features/more/menu';

const mockOpenPage = jest.fn();
jest.mock('@/navigation/routes', () => ({
  useRootNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
  openPage: (...args: unknown[]) => mockOpenPage(...args),
}));

// The day card has its own tests; here only the cards under it matter.
jest.mock('@/features/home/ui/MyDayCard', () => ({ MyDayCard: () => null }));

const asked: { method: string; url: string; body?: any; params?: any }[] = [];
let notes: object[] = [];
let canSeeAll = false;
let failWith: string | null = null;
let inbox: { items: object[]; more: boolean } = { items: [], more: false };
let olderInbox: { items: object[]; more: boolean } = { items: [], more: false };

const child = (id: string, name: string, roll: number | null) => ({
  id,
  name,
  admissionNumber: `ADM-${id}`,
  place: { rollNumber: roll },
  primaryGuardian: null,
});
const klass = (label: string, id: string) => ({ classId: id, sectionId: null, label, post: null, subjects: ['English'] });

let classes = [klass('Class 5 - A', 'c5')];
const rosters: Record<string, object> = {
  c5: { ...klass('Class 5 - A', 'c5'), students: [child('s1', 'Asha Verma', 1), child('s2', 'Kabir Rao', 2)] },
  c7: { ...klass('Class 7', 'c7'), students: [child('s3', 'Mira Shah', 1)] },
};

function serve() {
  authedApi.defaults.adapter = async config => {
    const url = String(config.url);
    const method = String(config.method);
    const body = config.data ? JSON.parse(String(config.data)) : undefined;
    asked.push({ method, url, body, params: config.params });
    let data: unknown = { items: [] };
    if (url === '/classroom/my-class') {
      const id = config.params?.classId ?? classes[0].classId;
      data = { classes, open: rosters[id] };
    } else if (url === '/classroom/feedback/all') {
      data = config.params?.before ? olderInbox : inbox;
    } else if (url === '/classroom/feedback' && method === 'get') {
      data = { canSeeAll, items: notes };
    } else if (url === '/classroom/feedback' && method === 'post') {
      if (failWith) {
        return Promise.reject({ isAxiosError: true, response: { status: 400, data: { message: failWith }, config }, config });
      }
      const made = { id: `n${notes.length + 1}`, text: body.text, createdAt: '2026-12-18T10:36:00.000Z', author: { name: 'Ajay Bhadoria' }, mine: true };
      notes = [made, ...notes];
      data = made;
    }
    return { status: 200, statusText: '', headers: {}, config, data: { success: true, data } };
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
const press = async (label: string) => {
  const target = tree.root.findAll(n => n.props.accessibilityLabel === label && typeof n.props.onPress === 'function').at(-1);
  if (!target) {
    throw new Error(`no button "${label}"`);
  }
  await act(async () => target.props.onPress());
  await settle();
};
const pressRow = async (title: string) => {
  const row = tree.root
    .findAll(n => typeof n.props.onPress === 'function' && n.findAllByType(Text).some(t => [t.props.children].flat().join('') === title))
    .at(-1);
  if (!row) {
    throw new Error(`no row "${title}"`);
  }
  await act(async () => row.props.onPress());
  await settle();
};
const type = async (label: string, text: string) => {
  const box = tree.root.findAllByType(TextInput).find(n => n.props.accessibilityLabel === label);
  if (!box) {
    throw new Error(`no box "${label}"`);
  }
  await act(async () => box.props.onChangeText(text));
};

async function show(ui: React.ReactElement) {
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  await act(async () => {
    tree = ReactTestRenderer.create(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
  });
  await settle();
}

const teacher = (over: Partial<AuthUser> = {}) =>
  useSession.setState({
    user: { id: 'u', name: 'Ajay Bhadoria', role: 'teacher', tenantId: 's1', permissions: ['classwork.view', 'exams.view'], ...over } as AuthUser,
    tenant: { id: 's1', name: 'Shivpuri Public School', isActive: true, approvalStatus: 'approved' },
  });

beforeEach(() => {
  asked.length = 0;
  notes = [];
  canSeeAll = false;
  failWith = null;
  inbox = { items: [], more: false };
  olderInbox = { items: [], more: false };
  classes = [klass('Class 5 - A', 'c5')];
  mockOpenPage.mockClear();
  serve();
  teacher();
});

afterEach(async () => {
  await act(async () => tree?.unmount());
  client?.clear();
});

describe('the children of my class', () => {
  it('lists them by name, and a tap opens that child', async () => {
    const open = jest.fn();
    await show(<FeedbackScreen onOpen={open} />);
    expect(words()).toContain('Asha Verma');
    expect(words()).toContain('Kabir Rao');
    await pressRow('Asha Verma');
    expect(open).toHaveBeenCalledWith({ id: 's1', name: 'Asha Verma' });
  });

  it('a teacher of two classes picks the class first', async () => {
    classes = [klass('Class 5 - A', 'c5'), klass('Class 7', 'c7')];
    await show(<FeedbackScreen onOpen={jest.fn()} />);
    expect(words()).not.toContain('Mira Shah');
    await press('Class 7');
    expect(words()).toContain('Mira Shah');
    expect(words()).not.toContain('Asha Verma');
  });

  it('says so when no class is given to the teacher', async () => {
    classes = [];
    authedApi.defaults.adapter = async config => ({ status: 200, statusText: '', headers: {}, config, data: { success: true, data: { classes: [], open: null } } });
    await show(<FeedbackScreen onOpen={jest.fn()} />);
    expect(words()).toContain('No class is given to you yet.');
  });
});

describe('one child’s feedback', () => {
  it('writes a note: it goes to the server with the child, then shows with the writer, the day and the time', async () => {
    await show(<StudentFeedbackScreen studentId="s1" name="Asha Verma" />);
    expect(words()).toContain('Asha Verma');
    await type('Feedback', '  Reads well but forgets the homework.  ');
    await press('Save feedback');
    const post = asked.find(a => a.method === 'post');
    expect(post?.url).toBe('/classroom/feedback');
    expect(post?.body).toEqual({ studentId: 's1', text: 'Reads well but forgets the homework.' });
    expect(words()).toContain('Reads well but forgets the homework.');
    expect(words()).toContain('Ajay Bhadoria');
    expect(words()).toContain('18 Dec, 4:06 pm');
  });

  it('an empty note is not sent', async () => {
    await show(<StudentFeedbackScreen studentId="s1" name="Asha Verma" />);
    await type('Feedback', '   ');
    await press('Save feedback');
    expect(asked.filter(a => a.method === 'post')).toHaveLength(0);
    expect(words()).toContain('Write the feedback');
  });

  it('keeps what was typed when the server refuses, and says why', async () => {
    failWith = 'Keep it within 1000 letters';
    await show(<StudentFeedbackScreen studentId="s1" name="Asha Verma" />);
    await type('Feedback', 'A long note');
    await press('Save feedback');
    expect(words()).toContain('Keep it within 1000 letters');
    expect(tree.root.findAllByType(TextInput).find(n => n.props.accessibilityLabel === 'Feedback')?.props.value).toBe('A long note');
  });

  it('a subject teacher reads their own notes; the class teacher reads everyone’s with who wrote them', async () => {
    notes = [{ id: 'n1', text: 'Needs to sit in front', createdAt: '2026-12-17T05:00:00.000Z', author: { name: 'Dev Patel' }, mine: false }];
    canSeeAll = false;
    await show(<StudentFeedbackScreen studentId="s1" name="Asha Verma" />);
    expect(words()).toContain('Your feedback');
    await act(async () => tree.unmount());
    canSeeAll = true;
    await show(<StudentFeedbackScreen studentId="s1" name="Asha Verma" />);
    expect(words()).toContain('All feedback');
    expect(words()).toContain('Needs to sit in front');
    expect(words()).toContain('Dev Patel');
  });

  it('says there is none yet', async () => {
    await show(<StudentFeedbackScreen studentId="s1" name="Asha Verma" />);
    expect(words()).toContain('No feedback yet.');
  });
});

describe('where a teacher finds it', () => {
  it('is a card on the home beside CW & HW, Add marks and My leave, and opens the page', async () => {
    await show(<TeacherHome onProfile={jest.fn()} onTimeTable={jest.fn()} onMore={jest.fn()} />);
    const labels = ['CW & HW', 'Add marks', 'My leave', 'Feedback'];
    const at = labels.map(l => words().indexOf(l));
    expect(at.every(i => i >= 0)).toBe(true);
    expect(at).toEqual([...at].sort((a, b) => a - b));
    await press('Feedback');
    expect(mockOpenPage).toHaveBeenCalledWith(expect.anything(), 'Feedback');
  });

  it('is in the More menu under Teaching, right after Class tests, for teachers only', () => {
    const titles = (u: Partial<AuthUser>) =>
      menuFor({ id: 'me', name: 'A', tenantId: 's1', ...u } as AuthUser)
        .find(g => g.group === 'Teaching')
        ?.entries.map(e => e.title) ?? [];
    const mine = titles({ role: 'teacher', permissions: ['classwork.view', 'exams.view'] });
    expect(mine[mine.indexOf('Class tests') + 1]).toBe('Feedback');
    expect(titles({ role: 'school_admin' })).not.toContain('Feedback');
  });
});

describe('the school\u2019s Feedback Inbox', () => {
  const entry = (id: string, text: string, createdAt: string, over: object = {}) => ({
    id,
    text,
    createdAt,
    author: { name: 'Dev Patel' },
    student: { id: 's1', name: 'Asha Verma' },
    classLabel: 'Class 5 - A',
    ...over,
  });

  it('lists the notes with the child, the class, who wrote them, the day and the time', async () => {
    teacher({ role: 'school_admin' });
    inbox = { items: [entry('n2', 'Needs to sit in front', '2026-12-18T10:36:00.000Z'), entry('n1', 'Reads well', '2026-12-17T05:00:00.000Z', { student: { id: 's2', name: 'Kabir Rao' }, author: { name: 'Meena Singh' } })], more: false };
    await show(<FeedbackInboxScreen />);
    const text = words();
    for (const part of ['Asha Verma', 'Class 5 - A', 'Needs to sit in front', 'Dev Patel · 18 Dec, 4:06 pm', 'Kabir Rao', 'Reads well', 'Meena Singh · 17 Dec, 10:30 am']) {
      expect(text).toContain(part);
    }
    expect(tree.root.findAll(n => n.props.accessibilityLabel === 'Show older')).toHaveLength(0);
  });

  it('Show older adds the notes before the last one read', async () => {
    teacher({ role: 'school_admin' });
    inbox = { items: [entry('n2', 'Needs to sit in front', '2026-12-18T10:36:00.000Z')], more: true };
    olderInbox = { items: [entry('n1', 'Forgot the homework', '2026-12-10T05:00:00.000Z')], more: false };
    await show(<FeedbackInboxScreen />);
    await press('Show older');
    const asked2 = asked.filter(a => a.url === '/classroom/feedback/all');
    expect(asked2).toHaveLength(2);
    expect(asked2[1].params).toEqual({
      before: '2026-12-18T10:36:00.000Z',
      beforeId: 'n2',
    });
    expect(words()).toContain('Forgot the homework');
    expect(words()).toContain('Needs to sit in front');
    expect(tree.root.findAll(n => n.props.accessibilityLabel === 'Show older')).toHaveLength(0);
  });

  it('says there is none yet', async () => {
    teacher({ role: 'school_admin' });
    await show(<FeedbackInboxScreen />);
    expect(words()).toContain('No feedback yet.');
  });

  it('is in the menu for the school admin and the principal, not for a teacher', () => {
    const titles = (u: Partial<AuthUser>) => menuFor({ id: 'me', name: 'A', tenantId: 's1', ...u } as AuthUser).flatMap(g => g.entries.map(e => e.title));
    expect(titles({ role: 'school_admin' })).toContain('Feedback Inbox');
    expect(titles({ role: 'principal' })).toContain('Feedback Inbox');
    expect(titles({ role: 'teacher', permissions: ['classwork.view'] })).not.toContain('Feedback Inbox');
  });
});
