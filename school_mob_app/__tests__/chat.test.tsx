/** Chat: the people of the school, and one conversation, as on the website. */
import React from 'react';
import { Text, TextInput } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { authedApi } from '@/core/network/apiClient';
import { staleForAreas } from '@/core/realtime/liveData';
import { useSession } from '@/core/session/sessionStore';
import type { AuthUser } from '@/core/session/types';
import { inGroup } from '@/features/chat/model';
import { ListRow } from '@/shared/ui/kit';
import { ChatScreen } from '@/features/chat/ui/ChatScreen';
import { useChatTerms } from '@/features/chat/ui/ChatTerms';
import { ChatThreadScreen } from '@/features/chat/ui/ChatThreadScreen';

const mockNavigate = jest.fn();
jest.mock('@/navigation/routes', () => ({
  useRootNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn() }),
}));

const person = (over: object) => ({
  userId: 'u1',
  name: 'Meena Rao',
  role: 'teacher',
  roleLabel: 'Teacher',
  lastText: null,
  lastAt: null,
  lastMine: false,
  unread: 0,
  canChat: true,
  note: null,
  recordId: null,
  ...over,
});

const people = [
  person({
    userId: 'u1',
    lastText: 'See you at 9',
    lastAt: new Date().toISOString(),
    unread: 2,
  }),
  person({
    userId: 'u2',
    name: 'Anil Kapoor',
    role: 'accountant',
    roleLabel: 'Accountant',
    lastText: 'Fees sheet sent',
    lastMine: true,
    lastAt: new Date().toISOString(),
  }),
  person({
    userId: 'teacher-9',
    name: 'Vivek Jain',
    canChat: false,
    note: 'No login yet',
    recordId: 'r9',
  }),
];

const message = (id: string, fromId: string, text: string) => ({
  id,
  fromId,
  toId: fromId === 'me' ? 'u1' : 'me',
  text,
  readAt: null,
  createdAt: '2026-12-05T09:00:00.000Z',
});

const asked: { method: string; url: string; params: unknown; body: unknown }[] =
  [];

function serve() {
  authedApi.defaults.adapter = async config => {
    const url = String(config.url);
    const method = String(config.method);
    const params = (config.params ?? {}) as Record<string, unknown>;
    const body = config.data ? JSON.parse(String(config.data)) : undefined;
    asked.push({ method, url, params, body });
    let data: unknown;
    if (url === '/chat/people') {
      data = people;
    } else if (url === '/chat/u1/messages' && method === 'get') {
      data = params.before
        ? { items: [message('m0', 'u1', 'Good morning')], hasMore: false }
        : {
            items: [
              message('m1', 'u1', 'Is the sheet ready?'),
              message('m2', 'me', 'Yes, sending now'),
            ],
            hasMore: true,
          };
    } else if (url === '/chat/u1/messages' && method === 'post') {
      data = message('m3', 'me', body.text);
    } else if (url === '/chat/u1/read') {
      data = { unread: 0 };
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
  for (let i = 0; i < 5; i += 1) {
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

const pickRow = async (title: string) => {
  const row = tree.root
    .findAllByType(ListRow)
    .find(node => node.props.title === title);
  await act(async () => row?.props.onPress?.());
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

beforeEach(() => {
  asked.length = 0;
  mockNavigate.mockClear();
  serve();
  // Agreed to the rules of Chat before.
  useChatTerms.setState({ me: true });
  useSession.setState({
    user: {
      id: 'me',
      name: 'Poonam',
      role: 'teacher',
      tenantId: 's1',
    } as AuthUser,
  });
});

afterEach(async () => {
  await act(async () => tree?.unmount());
  client?.clear();
});

it('keeps the website’s four lists', () => {
  expect(inGroup('accountant', 'staff')).toBe(true);
  expect(inGroup('teacher', 'staff')).toBe(false);
  expect(inGroup('principal', 'admin')).toBe(true);
  expect(inGroup('teacher', 'all')).toBe(true);
});

it('reads the chat again when a message comes on the line', () => {
  expect(staleForAreas(['chat'])).toContain('chat');
});

describe('the people', () => {
  it('lists them with the last message and what is unread', async () => {
    await show(<ChatScreen tab />);
    const text = words();
    expect(text).toContain('Meena Rao');
    expect(text).toContain('See you at 9');
    expect(text).toContain('You: Fees sheet sent');
    expect(text).toContain('2');
    // Someone with no login is listed with the reason.
    expect(text).toContain('Teacher · No login yet');
  });

  it('shows one list at a time, and searches', async () => {
    await show(<ChatScreen tab />);
    await press('Staff');
    expect(words()).not.toContain('Meena Rao');
    expect(words()).toContain('Anil Kapoor');
    await press('All');
    const box = tree.root.findByType(TextInput);
    await act(async () => box.props.onChangeText('vivek'));
    expect(words()).toContain('Vivek Jain');
    expect(words()).not.toContain('Anil Kapoor');
  });

  it('opens a conversation, but not one with someone who has no login', async () => {
    await show(<ChatScreen tab />);
    await pickRow('Meena Rao');
    expect(mockNavigate).toHaveBeenCalledWith('ChatThread', {
      userId: 'u1',
      name: 'Meena Rao',
    });
    mockNavigate.mockClear();
    await pickRow('Vivek Jain');
    expect(mockNavigate).not.toHaveBeenCalled();
  });
});

describe('a conversation', () => {
  it('shows the messages, says they were read, and sends a new one', async () => {
    await show(
      <ChatThreadScreen userId="u1" name="Meena Rao" onBack={jest.fn()} />,
    );
    expect(words()).toContain('Is the sheet ready?');
    expect(words()).toContain('Yes, sending now');
    expect(asked.some(a => a.url === '/chat/u1/read')).toBe(true);

    const box = tree.root.findByType(TextInput);
    await act(async () => box.props.onChangeText('  On my way  '));
    await press('Send');
    const post = asked.find(
      a => a.method === 'post' && a.url === '/chat/u1/messages',
    );
    expect(post?.body).toEqual({ text: 'On my way' });
  });

  it('does not send an empty message', async () => {
    await show(
      <ChatThreadScreen userId="u1" name="Meena Rao" onBack={jest.fn()} />,
    );
    await press('Send');
    // Opening it says "read" (a post); a message is a post to /messages.
    expect(
      asked.some(a => a.url === '/chat/u1/messages' && a.method === 'post'),
    ).toBe(false);
  });

  it('reads the earlier messages on asking', async () => {
    await show(
      <ChatThreadScreen userId="u1" name="Meena Rao" onBack={jest.fn()} />,
    );
    await press('Earlier messages');
    const reads = asked.filter(
      a => a.url === '/chat/u1/messages' && a.method === 'get',
    );
    expect(reads.at(-1)?.params).toEqual({ before: 'm1', limit: 30 });
    expect(words()).toContain('Good morning');
  });
});
