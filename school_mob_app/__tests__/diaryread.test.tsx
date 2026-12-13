/** Teacher Daily Report: a written subject opens on its own screen (class work and homework in full, with photos); the list stays one line a subject. */
import React from 'react';
import { Image, Text } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { authedApi } from '@/core/network/apiClient';
import { useSession } from '@/core/session/sessionStore';
import type { AuthUser } from '@/core/session/types';
import { DiaryReadScreen } from '@/features/pages/ui/DiaryReadScreen';
import { PageViewScreen } from '@/features/pages/ui/PageViewScreen';
import type { DiaryReading } from '@/features/pages/types';

const mockNavigate = jest.fn();
jest.mock('@/navigation/routes', () => ({
  useRootNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn() }),
}));

const LONG = 'Read the whole chapter and write the answers. '.repeat(40).trim();
const item = (over: object) => ({
  classId: 'c1',
  sectionId: null,
  classLabel: 'Class 5',
  subjectId: 'sub1',
  subjectName: 'Maths',
  teacherName: 'Meena Rao',
  teacherAway: null,
  times: [{ start: '08:00', end: '08:40' }],
  due: true,
  chapters: [{ id: 'ch1', name: 'Fractions' }],
  entry: {
    taught: LONG,
    homework: 'Page 40',
    chapterId: 'ch1',
    writtenBy: { name: 'Meena Rao' },
    writtenAt: '2026-12-06T05:02:00.000Z',
    editedAt: '2026-12-06T05:02:00.000Z',
    files: [{ id: 'f1', part: 'homework', name: 'hw.jpg', contentType: 'image/jpeg', size: 10 }],
  },
  ...over,
});
const day = {
  holiday: null,
  items: [item({}), item({ subjectId: 'sub2', subjectName: 'Hindi', entry: null })],
};

let client: QueryClient;
let tree: ReactTestRenderer.ReactTestRenderer;
const asked: string[] = [];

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

async function render(element: React.ReactElement) {
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  await act(async () => {
    tree = ReactTestRenderer.create(<QueryClientProvider client={client}>{element}</QueryClientProvider>);
  });
  await settle();
}

beforeEach(() => {
  asked.length = 0;
  mockNavigate.mockClear();
  authedApi.defaults.adapter = async config => {
    asked.push(String(config.url));
    const isFile = String(config.url).includes('/classroom/diary/files/');
    return {
      status: 200,
      statusText: '',
      headers: {},
      config,
      data: isFile ? new Uint8Array([1, 2, 3]).buffer : { success: true, data: day },
    };
  };
  useSession.setState({ user: { id: 'me', name: 'Anuj', role: 'school_admin', tenantId: 's1' } as AuthUser });
});

afterEach(async () => {
  await act(async () => tree?.unmount());
  client?.clear();
});

describe('Teacher Daily Report list', () => {
  it('keeps one line a subject: no class work or homework words in the list', async () => {
    await render(<PageViewScreen title="Teacher Daily Report" />);
    expect(words()).toContain('Class 5 · Maths');
    expect(words()).toContain('Meena Rao · 8:00 AM');
    expect(words()).not.toContain('Read the whole chapter');
    expect(words()).not.toContain('Page 40');
  });

  it('a written subject goes to its own screen with everything it needs, and does not open below', async () => {
    await render(<PageViewScreen title="Teacher Daily Report" />);
    const row = tree.root.findAll(n => n.props.title === 'Class 5 · Maths' && typeof n.props.onPress === 'function').at(0);
    await act(async () => row?.props.onPress());
    expect(mockNavigate).toHaveBeenCalledTimes(1);
    const [route, reading] = mockNavigate.mock.calls[0] as [string, DiaryReading];
    expect(route).toBe('DiaryRead');
    expect(reading).toMatchObject({ title: 'Class 5 · Maths', sub: 'Meena Rao · 8:00 AM – 8:40 AM', chapter: 'Fractions', taught: LONG, homework: 'Page 40' });
    expect(reading.files).toHaveLength(1);
    expect(words()).not.toContain('Page 40');
  });

  it('a subject not written has nothing to open', async () => {
    await render(<PageViewScreen title="Teacher Daily Report" />);
    const row = tree.root.findAll(n => n.props.title === 'Class 5 · Hindi').at(0);
    expect(row?.props.onPress).toBeUndefined();
  });
});

describe('DiaryReadScreen', () => {
  const reading: DiaryReading = {
    title: 'Class 5 · Maths',
    sub: 'Meena Rao · 8:00 AM – 8:40 AM',
    chapter: 'Fractions',
    taught: LONG,
    homework: 'Page 40',
    files: [{ id: 'f1', part: 'homework', name: 'hw.jpg', contentType: 'image/jpeg', size: 10 }],
  };

  it('shows the class work and the homework apart, in full, with the photo of the homework and a Back button', async () => {
    const back = jest.fn();
    await render(<DiaryReadScreen reading={reading} onBack={back} />);
    const text = words();
    expect(text).toContain('Class work');
    expect(text).toContain('Homework');
    expect(text).toContain('Fractions');
    expect(text).toContain(LONG);
    expect(text).toContain('Page 40');
    // The photo belongs to the homework only.
    expect(tree.root.findAllByType(Image)).toHaveLength(1);
    expect(asked.filter(u => u.includes('diary/files/'))).toHaveLength(1);
    const button = tree.root.find(n => n.props.accessibilityLabel === 'Back' && typeof n.props.onPress === 'function');
    await act(async () => button.props.onPress());
    expect(back).toHaveBeenCalled();
  });

  it('says so when a half is empty', async () => {
    await render(<DiaryReadScreen reading={{ ...reading, homework: '', files: [], chapter: undefined }} onBack={jest.fn()} />);
    expect(words()).toContain('Nothing written');
    expect(tree.root.findAllByType(Image)).toHaveLength(0);
  });
});
