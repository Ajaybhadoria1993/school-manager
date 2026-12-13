/** CW & Homework on the phone: a teacher reads the day and writes class work and homework, with photos. */
import React from 'react';
import { Alert, Text, TextInput } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { launchCamera, launchImageLibrary } from 'react-native-image-picker';
import { authedApi } from '@/core/network/apiClient';
import { useSession } from '@/core/session/sessionStore';
import type { AuthUser } from '@/core/session/types';
import { toBase64 } from '@/features/classwork/api';
import {
  confirmWords,
  diaryBody,
  mayChange,
  mayWrite,
  type DiaryItem,
} from '@/features/classwork/model';
import { ClassworkScreen } from '@/features/classwork/ui/ClassworkScreen';
import { DiaryWriteScreen } from '@/features/classwork/ui/DiaryWriteScreen';

const mockNavigate = jest.fn();
jest.mock('@/navigation/routes', () => ({
  useRootNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn() }),
}));

const item = (over: Partial<DiaryItem>): DiaryItem => ({
  classId: 'c5',
  sectionId: null,
  classLabel: 'Class 5',
  subjectId: 'maths',
  subjectName: 'Maths',
  teacherName: 'Poonam Jain',
  teacherAway: null,
  times: [{ start: '08:00', end: '08:40' }],
  due: true,
  canWrite: true,
  chapters: [],
  editsLeft: 2,
  locked: false,
  entry: null,
  ...over,
});

const mine = [
  item({}),
  item({
    subjectId: 'sci',
    subjectName: 'Science',
    chapters: [
      { id: 'ch1', name: 'Plants', done: false },
      { id: 'ch2', name: 'Water', done: true },
    ],
    editsLeft: 1,
    entry: {
      taught: 'Roots and stems',
      homework: 'Draw a plant',
      chapterId: 'ch1',
      writtenBy: { name: 'Poonam Jain', role: 'teacher' },
      writtenAt: '2026-12-06T05:02:00.000Z',
      editedAt: '2026-12-06T05:30:00.000Z',
      files: [
        {
          id: 'f1',
          part: 'homework',
          name: 'hw.jpg',
          contentType: 'image/jpeg',
          size: 1000,
        },
      ],
    },
  }),
  item({ subjectId: 'art', subjectName: 'Art', due: false }),
];
const closed = item({
  subjectId: 'hin',
  subjectName: 'Hindi',
  editsLeft: 0,
  locked: true,
  entry: {
    taught: 'Vowels',
    homework: '',
    chapterId: null,
    writtenBy: { name: 'Poonam Jain', role: 'teacher' },
    writtenAt: '2026-12-05T05:02:00.000Z',
    editedAt: '2026-12-05T05:02:00.000Z',
  },
});
const ofClass = [
  item({
    subjectName: 'English',
    subjectId: 'eng',
    teacherName: 'Amit Pandey',
    canWrite: false,
  }),
];

const asked: {
  method: string;
  url: string;
  params: Record<string, unknown>;
  body: unknown;
}[] = [];
let mineItems = mine;
let myRequests: object[] = [];
let confirmed: { title: string; message?: string }[] = [];
let answer = 'Save';

function serve() {
  authedApi.defaults.adapter = async config => {
    const url = String(config.url);
    const method = String(config.method);
    const params = (config.params ?? {}) as Record<string, unknown>;
    asked.push({ method, url, params, body: config.data });
    let data: unknown = {};
    if (url === '/requests/mine') {
      data = { items: myRequests };
    } else if (url === '/requests') {
      data = { id: 'r1', status: 'pending' };
    } else if (url === '/classroom/day-diary') {
      data = {
        date: params.date,
        holiday: null,
        items: params.view === 'class' ? ofClass : mineItems,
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
  const target = tree.root
    .findAll(
      node =>
        node.props.accessibilityLabel === label &&
        typeof node.props.onPress === 'function',
    )
    .at(-1);
  if (!target) {
    throw new Error(`no button "${label}"`);
  }
  await act(async () => target.props.onPress());
  await settle();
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

const teacher = (over: object = {}) =>
  useSession.setState({
    user: {
      id: 'me',
      name: 'Poonam',
      role: 'teacher',
      tenantId: 's1',
      ...over,
    } as AuthUser,
  });

beforeEach(() => {
  asked.length = 0;
  mineItems = mine;
  myRequests = [];
  confirmed = [];
  answer = 'Save';
  jest.spyOn(Alert, 'alert').mockImplementation((title, message, buttons) => {
    confirmed.push({ title: title ?? '', message: message ?? undefined });
    buttons?.find(b => b.text === answer)?.onPress?.();
  });
  mockNavigate.mockClear();
  (launchCamera as jest.Mock)
    .mockReset()
    .mockResolvedValue({ didCancel: true });
  (launchImageLibrary as jest.Mock)
    .mockReset()
    .mockResolvedValue({ didCancel: true });
  serve();
  teacher();
});

afterEach(async () => {
  await act(async () => tree?.unmount());
  client?.clear();
});

describe('the rules', () => {
  it('turns a saved photo into base64 for the screen', () => {
    const text = (s: string) =>
      new Uint8Array([...s].map(c => c.charCodeAt(0)));
    expect(toBase64(text('Hello'))).toBe('SGVsbG8=');
    expect(toBase64(text('Hell'))).toBe('SGVsbA==');
    expect(toBase64(text('Man'))).toBe('TWFu');
  });

  it('lets only who the server allows write', () => {
    const user = { role: 'teacher' } as AuthUser;
    expect(mayWrite(user, item({}))).toBe(true);
    expect(mayWrite(user, item({ canWrite: false }))).toBe(false);
  });

  it('sends plain words as JSON, and a form when photos come or go', () => {
    const words1 = {
      classId: 'c',
      sectionId: null,
      date: '2026-12-06',
      subjectId: 's',
      taught: 'a',
      homework: 'b',
    };
    const none = { added: { taught: [], homework: [] }, removeFileIds: [] };
    expect(diaryBody(words1, none)).toBe(words1);
    const photo = { uri: 'file:///p.jpg', name: 'p.jpg', type: 'image/jpeg' };
    expect(
      diaryBody(words1, { ...none, added: { taught: [photo], homework: [] } }),
    ).toBeInstanceOf(FormData);
    expect(
      diaryBody(words1, { ...none, removeFileIds: ['f1'] }),
    ).toBeInstanceOf(FormData);
  });
});

describe('the rule of changing', () => {
  it('says what is left after this save', () => {
    // A new page of today: two changes still after it.
    expect(confirmWords(item({}))).toMatchObject({ title: 'Save this?' });
    expect(confirmWords(item({})).message).toContain('2 more times');
    // Written once, two left: this change leaves one.
    expect(
      confirmWords(item({ editsLeft: 2, entry: mine[1].entry })).message,
    ).toContain('once more');
    // The last change, or a day gone by (no change after the first save).
    expect(
      confirmWords(item({ editsLeft: 1, entry: mine[1].entry })).title,
    ).toBe('This is the last change');
    const past = confirmWords(item({ editsLeft: 0 }));
    expect(past.title).toBe('Save once');
    expect(past.message).toContain('cannot be edited');
  });

  it('does not let a locked page be changed', () => {
    const user = { role: 'teacher' } as AuthUser;
    expect(mayChange(user, item({}))).toBe(true);
    expect(mayChange(user, closed)).toBe(false);
  });
});

describe('the day', () => {
  it('shows when it was written and changed, and what is left', async () => {
    mineItems = [mine[1], closed];
    await show(<ClassworkScreen />);
    const text = words();
    // 05:02 UTC is 10:32 am in India.
    expect(text).toContain('Written 6 Dec, 10:32 am by Poonam Jain');
    expect(text).toContain('Last changed 6 Dec, 11:00 am');
    expect(text).toContain('1 change left');
    expect(text).toContain('Written 5 Dec, 10:32 am by Poonam Jain');
    expect(text).toContain('Cannot be changed now');
  });

  it('a day the teacher was absent says so and has no Write button (QA 2026-12-12)', async () => {
    mineItems = [item({ teacherAway: 'absent', canWrite: false })];
    await show(<ClassworkScreen />);
    expect(words()).toContain(
      'You were absent on this day, so its class work cannot be written.',
    );
    const buttons = tree.root.findAll(
      n =>
        typeof n.props.accessibilityLabel === 'string' &&
        /^(Write|Change) /.test(n.props.accessibilityLabel) &&
        typeof n.props.onPress === 'function',
    );
    expect(buttons).toHaveLength(0);
  });

  it('has no Change button on a locked page', async () => {
    mineItems = [mine[1], closed];
    await show(<ClassworkScreen />);
    const buttons = tree.root
      .findAll(
        n =>
          typeof n.props.accessibilityLabel === 'string' &&
          /^(Write|Change) /.test(n.props.accessibilityLabel) &&
          typeof n.props.onPress === 'function',
      )
      .map(n => n.props.accessibilityLabel);
    expect(buttons).toEqual(['Change Class 5 Science']);
  });

  it('lists my subjects with what was written, and the ones with no class today after', async () => {
    await show(<ClassworkScreen />);
    const text = words();
    expect(text).toContain('Class 5 · Maths');
    expect(text).toContain('Not written');
    expect(text).toContain('1 of 2 written');
    expect(text).toContain('Not on this day');
    expect(text).toContain('Class 5 · Art');
  });

  // 2026-12-10, the owner: "ek preview button do ... jisse cards jyada height me bade na lagen".
  it('keeps the cards short: the words and photos are behind the Preview button', async () => {
    await show(<ClassworkScreen />);
    expect(words()).not.toContain('Roots and stems');
    expect(words()).not.toContain('Draw a plant');
    // Nothing written: nothing to preview.
    const previews = tree.root
      .findAll(
        n =>
          /^Preview /.test(n.props.accessibilityLabel ?? '') &&
          typeof n.props.onPress === 'function',
      )
      .map(n => n.props.accessibilityLabel);
    expect([...new Set(previews)]).toEqual(['Preview Class 5 Science']);
    await press('Preview Class 5 Science');
    for (const line of [
      'CLASS WORK',
      'Roots and stems',
      'HOMEWORK',
      'Draw a plant',
    ]) {
      expect(words()).toContain(line);
    }
    expect(
      tree.root.findAll(
        n => n.props.accessibilityLabel === 'Open saved homework photo 1',
      ).length,
    ).toBeGreaterThan(0);
    await press('Close');
    expect(words()).not.toContain('Roots and stems');
  });

  it('opens the writing page for a subject', async () => {
    await show(<ClassworkScreen />);
    await press('Write Class 5 Maths');
    expect(mockNavigate).toHaveBeenCalledWith('DiaryWrite', {
      item: expect.objectContaining({ subjectId: 'maths' }),
      date: expect.any(String),
    });
  });

  it('has a My class view only for who holds a class, and it shows who takes each subject', async () => {
    await show(<ClassworkScreen />);
    expect(words()).not.toContain('My class');
    await act(async () => tree.unmount());
    teacher({ holdsClass: true });
    await show(<ClassworkScreen />);
    await press('My class');
    expect(words()).toContain('Class 5 · English');
    expect(words()).toContain('Amit Pandey');
    // A subject of another teacher is only looked at.
    const buttons = tree.root.findAll(
      n =>
        typeof n.props.accessibilityLabel === 'string' &&
        /^(Write|Change) /.test(n.props.accessibilityLabel) &&
        typeof n.props.onPress === 'function',
    );
    expect(buttons).toHaveLength(0);
  });

  it('opens a helper teacher, who has no subject, on My class', async () => {
    mineItems = [];
    teacher({ holdsClass: true });
    await show(<ClassworkScreen />);
    expect(asked.some(a => a.params.view === 'class')).toBe(true);
    expect(words()).toContain('Class 5 · English');
  });
});

describe('writing', () => {
  const open = (over: Partial<DiaryItem> = {}) =>
    show(
      <DiaryWriteScreen
        item={item(over)}
        date="2026-12-06"
        onBack={jest.fn()}
      />,
    );

  const type = async (label: string, text: string) => {
    const box = tree.root
      .findAll(
        n => n.props.accessibilityLabel === label && n.type === TextInput,
      )
      .at(0);
    await act(async () => box?.props.onChangeText(text));
  };

  const saved = () =>
    asked.find(a => a.method === 'put' && a.url === '/classroom/diary');

  it('saves class work and homework as plain words', async () => {
    await open();
    await type('Class work', '  Fractions  ');
    await type('Homework', 'Page 40');
    await press('Save');
    expect(JSON.parse(String(saved()?.body))).toEqual({
      classId: 'c5',
      sectionId: null,
      date: '2026-12-06',
      subjectId: 'maths',
      taught: 'Fractions',
      homework: 'Page 40',
    });
  });

  it('asks to cross-check before saving, and saves only when told to', async () => {
    answer = 'Check again';
    await open({ editsLeft: 0 });
    await type('Class work', 'Fractions');
    await press('Save');
    expect(confirmed).toHaveLength(1);
    expect(confirmed[0].title).toBe('Save once');
    expect(saved()).toBeUndefined();
    answer = 'Save';
    await press('Save');
    expect(saved()).toBeDefined();
  });

  it('will not save an empty page', async () => {
    await open();
    await press('Save');
    expect(saved()).toBeUndefined();
    expect(words()).toContain('Write something');
  });

  it('takes a photo with the camera and sends it as a form', async () => {
    (launchCamera as jest.Mock).mockResolvedValue({
      assets: [
        {
          uri: 'file:///cam.jpg',
          fileName: 'cam.jpg',
          type: 'image/jpeg',
          fileSize: 400000,
        },
      ],
    });
    await open();
    await press('Take homework photo');
    expect(words()).toContain('2 more');
    await press('Save');
    const body = saved()?.body as FormData;
    expect(body).toBeInstanceOf(FormData);
    const parts = [...(body as unknown as { keys(): Iterable<string> }).keys()];
    expect(parts).toContain('data');
    expect(parts).toContain('homeworkFiles');
    expect(parts).not.toContain('taughtFiles');
  });

  it('refuses a photo over 2 MB', async () => {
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
    await open();
    await press('Choose class work photo');
    expect(words()).toContain('3 more');
  });

  it('a saved photo is locked for the teacher (2026-12-08): the lock asks the school admin with a reason', async () => {
    await open(mine[1]);
    expect(
      tree.root.findAll(
        n => n.props.accessibilityLabel === 'Take off saved homework photo 1',
      ),
    ).toHaveLength(0);
    await press('Request to change saved homework photo 1');
    expect(words()).toContain('Send request to admin');
    const reason = tree.root.find(
      n => n.props.accessibilityLabel === 'Reason' && !!n.props.onChangeText,
    );
    await act(async () => reason.props.onChangeText('Wrong page'));
    await press('Send request');
    const post = asked.find(a => a.method === 'post' && a.url === '/requests');
    expect(JSON.parse(String(post?.body))).toEqual({
      kind: 'diary_photo',
      targetId: 'f1',
      part: 'photo',
      reason: 'Wrong page',
    });
  });

  it('shows the saved words and photo, and takes a saved photo off once the admin accepted the request', async () => {
    myRequests = [
      {
        id: 'r1',
        kind: 'diary_photo',
        targetId: 'f1',
        part: 'photo',
        status: 'approved',
      },
    ];
    await open(mine[1]);
    expect(tree.root.findAllByType(TextInput).map(n => n.props.value)).toEqual(
      expect.arrayContaining(['Roots and stems', 'Draw a plant']),
    );
    await press('Take off saved homework photo 1');
    await press('Save');
    const body = saved()?.body as FormData;
    const data = JSON.parse(
      String((body as unknown as { get(k: string): unknown }).get('data')),
    );
    expect(data.removeFileIds).toEqual(['f1']);
    expect(data.chapterId).toBe('ch1');
    expect(data.chapterDone).toBe(false);
  });

  it('a day whose homework is over (2026-12-08): class work is written, the homework box and its photos are closed', async () => {
    await open({ ...mine[1], homeworkOpen: false });
    const box = (label: string) =>
      tree.root.find(
        n => n.props.accessibilityLabel === label && n.type === TextInput,
      );
    expect(box('Homework').props.editable).toBe(false);
    expect(box('Class work').props.editable).not.toBe(false);
    expect(words()).toContain('Homework is given on the day');
    expect(
      tree.root.findAll(
        n => n.props.accessibilityLabel === 'Take homework photo',
      ),
    ).toHaveLength(0);
    expect(
      tree.root.findAll(
        n => n.props.accessibilityLabel === 'Take class work photo',
      ).length,
    ).toBeGreaterThan(0);
  });

  it('keeps the chapter and whether it is finished', async () => {
    await open({ chapters: mine[1].chapters });
    await press('2. Water');
    // "Water" is finished already: the tick starts on.
    await type('Class work', 'Rain');
    await press('Save');
    expect(JSON.parse(String(saved()?.body))).toMatchObject({
      chapterId: 'ch2',
      chapterDone: true,
    });
  });
});
