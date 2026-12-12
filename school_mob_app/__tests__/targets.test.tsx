/** Targets on the phone (docs/teaching-progress.md > Targets): the teacher's Target tab in CW & Homework, and the school's Teacher targets page. */
import React from 'react';
import { Alert, Text } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { authedApi } from '@/core/network/apiClient';
import { useSession } from '@/core/session/sessionStore';
import type { AuthUser } from '@/core/session/types';
import { teacherTargets } from '@/features/pages/defs/timing';
import {
  changesSaved,
  draftOf,
  lineProblem,
  linesOf,
  targetText,
  type SubjectTargets,
} from '@/features/targets/model';
import { ClassworkScreen } from '@/features/classwork/ui/ClassworkScreen';

jest.mock('@/navigation/routes', () => ({
  useRootNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
}));

const row = (over: Partial<SubjectTargets>): SubjectTargets => ({
  classId: 'c8',
  sectionId: null,
  classLabel: 'Class 8',
  subjectId: 'hindi',
  subjectName: 'Hindi',
  teacherName: 'Poonam',
  mine: true,
  targetId: 't1',
  setBy: { name: 'Poonam', at: '2026-12-01T05:00:00.000Z' },
  topicsDone: 1,
  topicsTotal: 6,
  lines: [{ id: 'a', chapters: 4, by: '2026-09-30', when: 'month_end' }],
  ...over,
});
const HINDI = row({});
const ENGLISH = row({
  subjectId: 'english',
  subjectName: 'English',
  teacherName: 'Dev Patel',
  mine: false,
  targetId: null,
  lines: [],
});

const asked: {
  method: string;
  url: string;
  params: Record<string, unknown>;
  body: unknown;
}[] = [];
let myRequests: object[] = [];

function serve() {
  authedApi.defaults.adapter = async config => {
    const url = String(config.url);
    const params = (config.params ?? {}) as Record<string, unknown>;
    asked.push({
      method: String(config.method),
      url,
      params,
      body: config.data,
    });
    let data: unknown = {};
    if (url === '/requests/mine') {
      data = { items: myRequests };
    } else if (url === '/classroom/targets') {
      data = { classes: [], rows: [HINDI, ENGLISH] };
    } else if (url === '/classroom/day-diary') {
      data = { date: params.date, holiday: null, items: [] };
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

const labelled = (label: string, prop = 'onPress') =>
  tree.root.findAll(
    node =>
      node.props.accessibilityLabel === label &&
      typeof node.props[prop] === 'function',
  );

const press = async (label: string) => {
  const target = labelled(label).at(-1);
  if (!target) {
    throw new Error(`no button "${label}"`);
  }
  await act(async () => target.props.onPress());
  await settle();
};

const type = async (label: string, text: string) => {
  const box = labelled(label, 'onChangeText').at(-1);
  if (!box) {
    throw new Error(`no box "${label}"`);
  }
  await act(async () => box.props.onChangeText(text));
  await settle();
};

const pressText = async (text: string) => {
  const node = tree.root
    .findAll(
      n =>
        typeof n.props.onPress === 'function' &&
        n
          .findAllByType(Text)
          .some(t => [t.props.children].flat().join('') === text),
    )
    .at(-1);
  if (!node) {
    throw new Error(`no "${text}"`);
  }
  await act(async () => node.props.onPress());
  await settle();
};

async function show() {
  client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  await act(async () => {
    tree = ReactTestRenderer.create(
      <QueryClientProvider client={client}>
        <ClassworkScreen />
      </QueryClientProvider>,
    );
  });
  await settle();
  await pressText('Target');
}

beforeEach(() => {
  asked.length = 0;
  myRequests = [];
  jest.spyOn(Alert, 'alert').mockImplementation((_title, _message, buttons) => {
    buttons?.find(b => b.text === 'Yes, save')?.onPress?.();
  });
  serve();
  useSession.setState({
    user: {
      id: 'me',
      name: 'Poonam',
      role: 'teacher',
      tenantId: 's1',
      holdsClass: true,
      permissions: ['classwork.view', 'classwork.manage'],
    } as AuthUser,
  });
});

afterEach(async () => {
  await act(async () => tree?.unmount());
  client?.clear();
});

describe('targets: the rules', () => {
  it('says a target in plain words and what a save changes', () => {
    expect(targetText(HINDI.lines[0])).toBe('4 chapters by 30 Sep');
    const draft = draftOf(HINDI);
    const added = [
      ...draft,
      { key: 'n', chapters: '2', by: '2026-10-31', when: 'month_end' as const },
    ];
    expect(changesSaved(HINDI, added)).toBe(false);
    expect(changesSaved(HINDI, [])).toBe(true);
    expect(lineProblem({ key: 'n', chapters: '3', by: '', when: '' })).toBe(
      'Choose the target date',
    );
    expect(linesOf(added)).toEqual([
      { id: 'a', chapters: 4, by: '2026-09-30', when: 'month_end' },
      { chapters: 2, by: '2026-10-31', when: 'month_end' },
    ]);
  });
});

describe('CW & Homework > Target', () => {
  it('shows my subject with its saved target locked, and the other subjects of my class to read', async () => {
    await show();
    expect(words()).toContain('1 of 6 topics done');
    expect(words()).toContain('4 chapters by 30 Sep');
    expect(words()).toContain('My class: Class 8');
    expect(words()).toContain('No target yet');
    expect(labelled('Chapters', 'onChangeText')).toHaveLength(0);
    expect(
      labelled('Request to change the targets of Class 8, Hindi').length,
    ).toBeGreaterThan(0);
  });

  it('Add target: a new line is checked, then saved after Are you sure', async () => {
    await show();
    await press('Add target');
    await press('Save targets');
    expect(words()).toContain('Enter 1 to 60 chapters');
    await type('Chapters', '3');
    await type('Target date day', '31');
    await type('Target date month', '10');
    await type('Target date year', '2026');
    await press('When');
    await press('Month end');
    await press('Save targets');
    const put = asked.find(
      a => a.method === 'put' && a.url === '/classroom/targets',
    );
    expect(JSON.parse(String(put?.body))).toEqual({
      classId: 'c8',
      sectionId: null,
      subjectId: 'hindi',
      lines: [
        { id: 'a', chapters: 4, by: '2026-09-30', when: 'month_end' },
        { chapters: 3, by: '2026-10-31', when: 'month_end' },
      ],
    });
  });

  it("with the admin's yes a saved target can be changed once", async () => {
    myRequests = [
      {
        id: 'r1',
        kind: 'subject_target',
        targetId: 't1',
        part: 'targets',
        status: 'approved',
        createdAt: '2026-12-08T05:00:00.000Z',
      },
    ];
    await show();
    expect(words()).toContain('You can change it once');
    expect(labelled('Chapters', 'onChangeText').length).toBeGreaterThan(0);
  });
});

describe('Teacher targets (the school)', () => {
  it('lists every subject with its teacher, topics done and targets, in one read', async () => {
    const view = await teacherTargets.load({
      tab: '',
      date: '',
      from: '',
      to: '',
      picked: {},
      choice: null,
      page: 1,
    });
    expect(asked.filter(a => a.url === '/classroom/targets')).toHaveLength(1);
    expect(view.sections[0].rows.map(r => [r.title, r.sub, r.tag])).toEqual([
      ['Class 8 · Hindi', 'Poonam · 1 of 6 topics done', '1 target'],
      ['Class 8 · English', 'Dev Patel · 1 of 6 topics done', 'Not set'],
    ]);
    expect(view.sections[0].rows[0].details).toEqual([
      ['4 chapters by 30 Sep', 'Month end'],
    ]);
  });
});
