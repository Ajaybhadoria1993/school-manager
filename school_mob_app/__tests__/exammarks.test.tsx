/** A teacher enters the marks of an exam paper for a class: out of, marks or Absent, checked first; a child's marks saved are locked (2026-12-08). */
import React from 'react';
import { Alert, Text, TextInput } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { authedApi } from '@/core/network/apiClient';
import { useSession } from '@/core/session/sessionStore';
import type { AuthUser } from '@/core/session/types';
import type { ChangeRequest } from '@/features/requests/model';
import {
  confirmWords,
  isHalfMark,
  nothingChanged,
  sheetProblem,
  withAbsent,
  type MarksSheet,
} from '@/features/exams/model';
import { ExamMarksScreen } from '@/features/exams/ui/ExamMarksScreen';

// The page is drawn outside a navigator here.
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ dispatch: jest.fn() }),
  usePreventRemove: jest.fn(),
}));

const ref = { paperId: 'p1', classId: 'c5', sectionId: null };

const sheetOf = (over: Partial<MarksSheet> = {}): MarksSheet => ({
  paperId: 'p1',
  label: 'Class 5',
  exam: { id: 'e1', name: 'Half-Yearly Exam' },
  subject: { id: 'maths', name: 'Mathematics' },
  date: '2026-12-03',
  startTime: '09:00',
  endTime: '10:00',
  maxMarks: 50,
  topic: 'Fractions',
  held: true,
  canWrite: true,
  entry: null,
  limited: true,
  marked: 0,
  average: null,
  students: [
    {
      id: 's1',
      name: 'Asha Verma',
      admissionNumber: 'ADM-1',
      rollNumber: 1,
      marks: null,
      absent: false,
    },
    {
      id: 's2',
      name: 'Kabir Rao',
      admissionNumber: 'ADM-2',
      rollNumber: 2,
      marks: null,
      absent: false,
    },
  ],
  ...over,
});

let served = sheetOf();
let refuse = false;
const asked: { method: string; url: string; body: unknown }[] = [];
let confirmed: { title: string; message?: string }[] = [];
let answer = 'Yes, save';
let mine: Partial<ChangeRequest>[] = [];

function serve() {
  authedApi.defaults.adapter = async config => {
    const url = String(config.url);
    const method = String(config.method);
    asked.push({
      method,
      url,
      body: config.data ? JSON.parse(String(config.data)) : undefined,
    });
    if (url === '/requests/mine') {
      return {
        status: 200,
        statusText: '',
        headers: {},
        config,
        data: { success: true, data: { items: mine } },
      };
    }
    if (method === 'put' && refuse) {
      const e = Object.assign(new Error('locked'), {
        isAxiosError: true,
        config,
        response: {
          status: 409,
          data: { success: false, message: 'Locked', code: 'MARKS_LOCKED' },
          headers: {},
          config,
        },
      });
      throw e;
    }
    return {
      status: 200,
      statusText: '',
      headers: {},
      config,
      data: { success: true, data: served },
    };
  };
}

let client: QueryClient;
let tree: ReactTestRenderer.ReactTestRenderer;
const onBack = jest.fn();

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
      n =>
        n.props.accessibilityLabel === label &&
        typeof n.props.onPress === 'function',
    )
    .at(-1);
  if (!target) {
    throw new Error(`no button "${label}"`);
  }
  await act(async () => target.props.onPress());
  await settle();
};
const type = async (label: string, text: string) => {
  const box = tree.root.findAll(
    n => n.props.accessibilityLabel === label && n.type === TextInput,
  )[0];
  await act(async () => box.props.onChangeText(text));
};
const box = (label: string) =>
  tree.root.findAll(
    n => n.props.accessibilityLabel === label && n.type === TextInput,
  )[0];
const put = () => asked.find(a => a.method === 'put');

async function show() {
  client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  await act(async () => {
    tree = ReactTestRenderer.create(
      <QueryClientProvider client={client}>
        <ExamMarksScreen sheetRef={ref} title="Mathematics" onBack={onBack} />
      </QueryClientProvider>,
    );
  });
  await settle();
}

beforeEach(() => {
  served = sheetOf();
  refuse = false;
  asked.length = 0;
  confirmed = [];
  answer = 'Yes, save';
  mine = [];
  onBack.mockClear();
  jest.spyOn(Alert, 'alert').mockImplementation((title, message, buttons) => {
    // Absent asks too: the teacher says yes.
    const absent = buttons?.find(
      b => b.text === 'Yes, absent' || b.text === 'Yes, take it off',
    );
    if (absent) {
      absent.onPress?.();
      return;
    }
    confirmed.push({ title: title ?? '', message: message ?? undefined });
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

describe('the rules', () => {
  it('takes whole and half marks only', () => {
    expect(isHalfMark(44.5)).toBe(true);
    expect(isHalfMark(33.3)).toBe(false);
    expect(isHalfMark(0)).toBe(true);
  });

  it('says what is wrong with a sheet as typed', () => {
    const e = (marks: string, absent = false) => ({ marks, absent });
    expect(sheetProblem('', [e('3')])).toBe('Write what the paper is out of');
    expect(sheetProblem('0', [e('3')])).toBe(
      'Out of is a whole number from 1 to 1000',
    );
    expect(sheetProblem('50', [e('33.3')])).toBe(
      'Marks are whole or half marks',
    );
    expect(sheetProblem('50', [e('51')])).toBe('Marks are out of 50');
    // An absent child has no marks to check.
    expect(sheetProblem('50', [e('', true), e('')])).toBeNull();
    expect(sheetProblem('50', [e('50'), e('44.5')])).toBeNull();
  });

  it('asks Are you sure: 15 minutes after they are saved, marks change only with the school admin’s leave; the admin is only asked to check', () => {
    expect(confirmWords(sheetOf()).title).toBe('Are you sure?');
    expect(confirmWords(sheetOf()).message).toContain(
      "for 15 minutes after they are first saved. After that they cannot be changed without the school admin's permission",
    );
    expect(confirmWords(sheetOf({ limited: false }))).toMatchObject({
      title: 'Save the marks?',
    });
  });

  it('Absent ticked and unticked keeps every box as typed, and an absent child is sent as absent only', () => {
    const typed = {
      marks: '',
      absent: false,
      parts: [
        { marks: '26', grade: null },
        { marks: '8', grade: null },
      ],
    };
    const gone = withAbsent(typed, true);
    expect(gone.absent).toBe(true);
    expect(gone.parts).toEqual(typed.parts);
    expect(withAbsent(gone, false)).toEqual(typed);
  });

  it('knows when nothing typed differs from the saved sheet', () => {
    const kids = sheetOf().students.map(s => ({
      ...s,
      marks: 30,
      absent: false,
    }));
    const [first] = kids;
    expect(nothingChanged(kids, {}, '50', '50')).toBe(true);
    expect(
      nothingChanged(
        kids,
        { [first.id]: { marks: '30.0', absent: false } },
        '50',
        '50',
      ),
    ).toBe(true);
    expect(
      nothingChanged(
        kids,
        { [first.id]: { marks: '31', absent: false } },
        '50',
        '50',
      ),
    ).toBe(false);
    expect(
      nothingChanged(
        kids,
        { [first.id]: { marks: '', absent: true } },
        '50',
        '50',
      ),
    ).toBe(false);
    expect(nothingChanged(kids, {}, '60', '50')).toBe(false);
  });
});

describe('entering the marks', () => {
  it('lists the children with the paper and what it is out of', async () => {
    await show();
    const text = words();
    expect(text).toContain('Mathematics');
    expect(text).toContain('Class 5 · Half-Yearly Exam');
    expect(text).toContain('Fractions');
    expect(text).toContain('Asha Verma');
    expect(text).toContain('Kabir Rao');
    expect(box('Marks out of').props.value).toBe('50');
  });

  it('asks to check first, and saves every child once with the marks, Absent and what it is out of', async () => {
    await show();
    await type('Marks of Asha Verma', '42.5');
    await press('Kabir Rao was absent');
    await press('Save marks');
    expect(confirmed).toHaveLength(1);
    expect(confirmed[0].title).toBe('Are you sure?');
    expect(put()?.body).toEqual({
      classId: 'c5',
      sectionId: null,
      maxMarks: 50,
      marks: [
        { studentId: 's1', marks: 42.5, absent: false },
        { studentId: 's2', marks: null, absent: true },
      ],
    });
    expect(onBack).toHaveBeenCalled();
  });

  it('does not save when told to check again', async () => {
    answer = 'Check again';
    await show();
    await type('Marks of Asha Verma', '40');
    await press('Save marks');
    expect(confirmed).toHaveLength(1);
    expect(put()).toBeUndefined();
    expect(onBack).not.toHaveBeenCalled();
  });

  it('takes what the class sheet is out of, and refuses marks above it', async () => {
    await show();
    await type('Marks out of', '20');
    await type('Marks of Asha Verma', '25');
    await press('Save marks');
    expect(put()).toBeUndefined();
    expect(confirmed).toHaveLength(0);
    expect(words()).toContain('Marks are out of 20');
    await type('Marks of Asha Verma', '18');
    await press('Save marks');
    expect((put()?.body as { maxMarks: number }).maxMarks).toBe(20);
  });

  it('an absent child is saved as absent only; unticking Absent brings back what was typed (2026-12-23)', async () => {
    await show();
    await type('Marks of Asha Verma', '30');
    await press('Asha Verma was absent');
    expect(box('Marks of Asha Verma').props.value).toBe('');
    await press('Asha Verma was absent');
    expect(box('Marks of Asha Verma').props.value).toBe('30');
    await press('Asha Verma was absent');
    await press('Save marks');
    const sent = (
      put()?.body as { marks: { absent: boolean; marks: number | null }[] }
    ).marks[0];
    expect(sent.absent).toBe(true);
    expect(sent.marks).toBeNull();
  });
});

describe('entered once; a change takes the admin’s leave', () => {
  const entered = (over: Partial<MarksSheet> = {}) =>
    sheetOf({
      entry: {
        enteredAt: '2026-12-06T05:02:00.000Z',
        editedAt: '2026-12-06T05:02:00.000Z',
        enteredBy: 'Meena Singh',
        editedBy: 'Meena Singh',
      },
      marked: 2,
      students: sheetOf().students.map(s => ({
        ...s,
        marks: 30,
        locked: true,
      })),
      ...over,
    });

  it('shows when the marks were entered; each child is locked with Request to change, and the out-of stays', async () => {
    served = entered();
    await show();
    expect(words()).toContain('Entered 6 Dec, 10:32 am by Meena Singh');
    expect(words()).toContain('Marks are locked 15 minutes after they are saved');
    expect(box('Marks of Asha Verma').props.editable).toBe(false);
    expect(box('Marks out of').props.editable).toBe(false);
    await press('Request to change the marks of Asha Verma');
    expect(words()).toContain('Send request to admin');
  });

  it('Save with nothing changed says so, asks nothing and sends nothing: the one change is kept (2026-12-08)', async () => {
    served = entered();
    await show();
    await press('Save marks');
    expect(confirmed).toHaveLength(0);
    expect(put()).toBeUndefined();
    // Typed the same mark again: still nothing changed.
    await type('Marks of Asha Verma', '30');
    await press('Save marks');
    expect(confirmed).toHaveLength(0);
  });

  it('a request the admin accepted opens that child only; a waiting one says Request sent', async () => {
    served = entered();
    const req = (part: string, status: ChangeRequest['status']) => ({
      id: `r-${part}`,
      kind: 'marks' as const,
      targetId: 'p1',
      part,
      status,
    });
    mine = [req('s1', 'approved'), req('s2', 'pending')];
    await show();
    expect(box('Marks of Asha Verma').props.editable).toBe(true);
    expect(box('Marks of Kabir Rao').props.editable).toBe(false);
    expect(words()).toContain('Request sent');
    await type('Marks of Asha Verma', '35');
    await press('Save marks');
    expect(
      (put()?.body as { marks: { marks: number | null }[] }).marks[0].marks,
    ).toBe(35);
  });

  it('does not let the school be locked out: a sheet the school may change shows Save', async () => {
    served = entered({
      limited: false,
      students: sheetOf().students.map(s => ({
        ...s,
        marks: 30,
        locked: false,
      })),
    });
    answer = 'Save';
    await show();
    expect(words()).not.toContain('Marks are locked 15 minutes after they are saved');
    await type('Marks of Asha Verma', '33');
    await press('Save marks');
    expect(confirmed[0].title).toBe('Save the marks?');
  });

  it('only looks at a sheet that is not the teacher’s, and at one not held yet', async () => {
    served = sheetOf({ canWrite: false });
    await show();
    expect(words()).toContain('another teacher enters them');
    await act(async () => tree.unmount());
    served = sheetOf({ held: false });
    await show();
    expect(words()).toContain('once the paper has been held');
    expect(
      tree.root.findAll(n => n.props.accessibilityLabel === 'Save marks'),
    ).toHaveLength(0);
  });

  it('keeps the screen and reads the sheet again when the server says it is locked', async () => {
    refuse = true;
    await show();
    await type('Marks of Asha Verma', '35');
    await press('Save marks');
    expect(onBack).not.toHaveBeenCalled();
    // The sheet was read again after the refusal.
    expect(asked.filter(a => a.method === 'get').length).toBeGreaterThan(1);
  });
});
