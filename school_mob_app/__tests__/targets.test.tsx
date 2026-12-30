/** Targets on the phone (docs/teaching-progress.md > Targets): the teacher's Target tab in Syllabus & Target, and the school's Teacher targets page. */
import React from 'react';
import { Text } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { authedApi } from '@/core/network/apiClient';
import { useSession } from '@/core/session/sessionStore';
import type { AuthUser } from '@/core/session/types';
import { teacherTargets } from '@/features/pages/defs/timing';
import {
  formOf,
  formProblems,
  inputOf,
  targetText,
  type SubjectTargets,
} from '@/features/targets/model';
import { SyllabusTargetScreen } from '@/features/syllabus/ui/SyllabusTargetScreen';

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
  lines: [],
});

const asked: {
  method: string;
  url: string;
  params: Record<string, unknown>;
  body: unknown;
}[] = [];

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
    if (url === '/classroom/targets') {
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
        <SyllabusTargetScreen />
      </QueryClientProvider>,
    );
  });
  await settle();
  await pressText('Target');
}

beforeEach(() => {
  asked.length = 0;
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
  it('says a target in plain words, checks its boxes and keeps a name with its chapter', () => {
    expect(targetText(HINDI.lines[0])).toBe('4 chapters by 30 Sep');
    const line = {
      id: 'b',
      chapters: 3,
      from: 5,
      to: 7,
      names: ['Poems', '', 'Letters'],
      by: '2026-10-31',
      when: 'month_end' as const,
    };
    expect(targetText(line)).toBe('Chapter 5 to 7 by 31 Oct');
    expect(formProblems({ ...formOf(line), to: '2' })).toEqual({
      to: '5 or more',
    });
    expect(inputOf({ ...formOf(line), from: '7', to: '8' }, 'b')).toEqual({
      id: 'b',
      from: 7,
      to: 8,
      names: ['Letters', ''],
      by: '2026-10-31',
      when: 'month_end',
    });
  });
});

describe('Syllabus & Target > Target', () => {
  it('shows my subject with its saved target to edit or remove (no lock), and the other subjects of my class to read', async () => {
    await show();
    expect(words()).toContain('1 of 6 chapters done');
    expect(words()).toContain('My class: Class 8');
    expect(words()).toContain('No target yet');
    expect(words()).toContain('4 chapters');
    expect(words()).toContain('By 30 Sep · Month end');
    expect(labelled('Edit 4 chapters by 30 Sep')).not.toHaveLength(0);
    expect(words()).not.toMatch(/Request/);
    expect(asked.some(a => a.url === '/requests/mine')).toBe(false);
  });

  it('Add target: a window with the chapters, their names, the date and when; checked, then saved', async () => {
    await show();
    await press('Add target, Class 8, Hindi');
    await press('Save target');
    expect(words()).toContain('Enter the first chapter');
    expect(asked.some(a => a.method === 'put')).toBe(false);
    await type('From chapter', '5');
    await type('To chapter', '6');
    await press('Chapter names (optional)');
    await type('Chapter 6', 'Letters');
    await type('Target date day', '31');
    await type('Target date month', '10');
    await type('Target date year', '2026');
    await press('Month end');
    await press('Save target');
    const put = asked.find(
      a => a.method === 'put' && a.url === '/classroom/targets',
    );
    expect(JSON.parse(String(put?.body))).toEqual({
      classId: 'c8',
      sectionId: null,
      subjectId: 'hindi',
      lines: [
        { id: 'a', chapters: 4, by: '2026-09-30', when: 'month_end' },
        {
          from: 5,
          to: 6,
          names: ['', 'Letters'],
          by: '2026-10-31',
          when: 'month_end',
        },
      ],
    });
    expect(labelled('Save target')).toHaveLength(0);
  });

  it('Remove asks first, and works only after its box is ticked', async () => {
    await show();
    await press('Remove 4 chapters by 30 Sep');
    expect(words()).toContain('Are you sure you want to remove it?');
    expect(labelled('Remove').at(-1)?.props.disabled).toBe(true);
    await press('Yes, remove this target');
    expect(labelled('Remove').at(-1)?.props.disabled).toBe(false);
    await press('Remove');
    const put = asked.find(a => a.method === 'put');
    expect(JSON.parse(String(put?.body)).lines).toEqual([]);
  });
});

describe('Teacher targets (the school)', () => {
  it('lists every subject with its teacher, chapters done and targets, in one read', async () => {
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
      ['Class 8 · Hindi', 'Poonam · 1 of 6 chapters done', '1 target'],
      ['Class 8 · English', 'Dev Patel · 1 of 6 chapters done', 'Not set'],
    ]);
    expect(view.sections[0].rows[0].details).toEqual([
      ['4 chapters by 30 Sep', 'Month end'],
    ]);
  });
});
