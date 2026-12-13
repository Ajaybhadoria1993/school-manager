/** Making a joining letter on the phone (the reception, 2026-12-07): the template is filled from the record, and one request makes it. */
import React from 'react';
import { Text } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { authedApi } from '@/core/network/apiClient';
import { useSession } from '@/core/session/sessionStore';
import type { AuthUser } from '@/core/session/types';
import { MakeLetterScreen } from '@/features/office/ui/MakeLetterScreen';
import { checkLetter, fillLetter, letterDay, letterInput, letterWords } from '@/features/office/letterModel';

const overview = {
  schoolName: 'Sunrise School',
  people: [
    { key: 't:t1', type: 'teacher', id: 't1', name: 'Meena Singh', post: 'PGT Maths', employeeCode: 'T1', joiningDate: '2026-04-01', working: true, hasLogin: false, joining: null, experience: null },
  ],
  templates: {
    joining: { key: 'j', name: 'Standard', body: 'Dear {name},\nWe appoint you as {post} at {school name} from {joining date}.\nSalary: {salary}' },
    experience: { key: 'e', name: 'Standard', body: 'Worked till {last working day}' },
  },
};

let tree: ReactTestRenderer.ReactTestRenderer;
let client: QueryClient;
let posted: { url: string; body: Record<string, unknown> }[] = [];
const done = jest.fn();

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

beforeEach(() => {
  posted = [];
  done.mockClear();
  authedApi.defaults.adapter = async config => {
    let data: unknown = overview;
    if (String(config.method) !== 'get') {
      posted.push({ url: String(config.url), body: JSON.parse(String(config.data)) });
      data = { id: 'l1', number: 'JL/2026/1' };
    }
    return { status: 200, statusText: '', headers: {}, config, data: { success: true, data } };
  };
  useSession.setState({ user: { id: 'me', name: 'Sunita', role: 'receptionist', tenantId: 's1' } as AuthUser });
});

afterEach(async () => {
  await act(async () => tree?.unmount());
  client?.clear();
});

describe('the words of a letter', () => {
  it('writes a day in full and leaves out the line of an empty salary', () => {
    expect(letterDay('2026-04-01')).toBe('1 April 2026');
    const boxes = { post: 'PGT', joiningDate: '2026-04-01', lastDay: '', salary: '', probation: '', timing: '' };
    const text = fillLetter(overview.templates.joining.body, letterWords({ name: 'Meena Singh', employeeCode: null }, 'Sunrise School', boxes));
    expect(text).toBe('Dear Meena Singh,\nWe appoint you as PGT at Sunrise School from 1 April 2026.');
  });

  it('says what is wrong in the server’s words, and sends the last day only for an experience letter', () => {
    const boxes = { post: '', joiningDate: '', lastDay: '', salary: ' 25,000 ', probation: '', timing: '' };
    expect(checkLetter('experience', boxes, '', '2026-12-07')).toEqual({
      post: 'Enter the post',
      joiningDate: 'Enter the joining date',
      lastDay: 'Enter the last working day',
      body: 'Write the letter',
    });
    expect(letterInput('joining', { ...boxes, post: 'PGT' }, ' Dear ')).toMatchObject({ kind: 'joining', salary: '25,000', body: 'Dear' });
    expect(letterInput('experience', { ...boxes, lastDay: '2026-12-01' }, 'x')).toMatchObject({ lastDay: '2026-12-01' });
  });
});

describe('MakeLetterScreen', () => {
  it('shows the template filled from the record and makes the letter with one request', async () => {
    client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
    await act(async () => {
      tree = ReactTestRenderer.create(
        <QueryClientProvider client={client}>
          <MakeLetterScreen type="teacher" personId="t1" kind="joining" onBack={jest.fn()} onDone={done} />
        </QueryClientProvider>,
      );
    });
    await settle();
    const letter = tree.root.find(n => n.props.accessibilityLabel === 'Letter' && typeof n.props.onChangeText === 'function');
    expect(letter.props.value).toContain('We appoint you as PGT Maths at Sunrise School from 1 April 2026.');
    const button = tree.root.find(n => n.props.accessibilityLabel === 'Make letter' && typeof n.props.onPress === 'function');
    await act(async () => button.props.onPress());
    await settle();
    expect(posted).toHaveLength(1);
    expect(posted[0].url).toBe('/letters/people/teacher/t1');
    expect(posted[0].body).toMatchObject({ kind: 'joining', post: 'PGT Maths', joiningDate: '2026-04-01' });
    expect(done).toHaveBeenCalled();
    expect(words()).not.toContain('Enter the post');
  });
});
