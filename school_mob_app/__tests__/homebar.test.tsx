/** The blue bottom bar with its raised circle, and the home header that says whose class teacher one is (2026-12-10). */
import React from 'react';
import { StyleSheet, Text } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { authedApi } from '@/core/network/apiClient';
import { useSession } from '@/core/session/sessionStore';
import type { AuthUser } from '@/core/session/types';
import { classPostLine } from '@/features/home/model';
import { HomeShell } from '@/features/home/ui/HomeShell';
import { BottomBar } from '@/shared/ui/BottomBar';
import { Icon } from '@/shared/ui/Icon';
import { SheetWindow } from '@/shared/ui/SheetWindow';

// A phone with Back / Home / Recents buttons: 48 of the screen is theirs.
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 24, bottom: 48, left: 0, right: 0 }),
}));
jest.mock('@/navigation/routes', () => ({
  useRootNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
}));

let tree: ReactTestRenderer.ReactTestRenderer;
let client: QueryClient;
const asked: string[] = [];
let classes: object[] = [];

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

const mine = (label: string, over: object = {}) => ({ classId: label, sectionId: null, label, isClassTeacher: true, ...over });

beforeEach(() => {
  asked.length = 0;
  classes = [];
  authedApi.defaults.adapter = async config => {
    asked.push(String(config.url));
    const data = String(config.url).includes('my-classes') ? { items: classes } : { items: [], unread: 0 };
    return { status: 200, statusText: '', headers: {}, config, data: { success: true, data } };
  };
});

afterEach(async () => {
  await act(async () => tree?.unmount());
  client?.clear();
});

async function openHome(user: Partial<AuthUser>) {
  useSession.setState({
    user: { id: 'me', name: 'Meena Sharma', role: 'teacher', tenantId: 's1', ...user } as AuthUser,
    tenant: { id: 's1', name: 'Sunrise Public School', isActive: true, approvalStatus: 'approved' },
  });
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  await act(async () => {
    tree = ReactTestRenderer.create(
      <QueryClientProvider client={client}>
        <HomeShell onProfile={jest.fn()}>
          <Text>today</Text>
        </HomeShell>
      </QueryClientProvider>,
    );
  });
  await settle();
}

describe('the class a teacher is the class teacher of, in words', () => {
  it('names the class, short when it has a section; a Mother teacher is called so; others have nothing', () => {
    expect(classPostLine([mine('Class 5 - A')])).toBe('Class Teacher · 5 - A');
    expect(classPostLine([mine('Class 5A')])).toBe('Class Teacher · 5A');
    expect(classPostLine([mine('Class 2'), mine('Class 6B')])).toBe('Class Teacher · Class 2, 6B');
    expect(classPostLine([mine('Nursery', { isMotherTeacher: true })])).toBe('Mother Teacher · Nursery');
    expect(classPostLine([mine('Class 8', { isClassTeacher: false })])).toBe('');
    expect(classPostLine([])).toBe('');
  });
});

describe('the home header', () => {
  it('says which class a class teacher holds, beside the name', async () => {
    classes = [mine('Class 5A'), mine('Class 8', { isClassTeacher: false })];
    await openHome({ holdsClass: true });
    expect(words()).toContain('Class Teacher · 5A');
    expect(words()).toContain('Sunrise Public School');
    expect(words()).not.toContain('Class 8');
  });

  it('a teacher with no class, and the office, have their role beside the name and read no classes', async () => {
    await openHome({});
    expect(words()).toContain('Meena Sharma\nTeacher\nSunrise Public School');
    expect(asked.filter(u => u.includes('my-classes'))).toHaveLength(0);

    await act(async () => tree.unmount());
    await openHome({ role: 'school_admin' });
    expect(words()).toContain('Meena Sharma\nAdmin\nSunrise Public School');
    expect(words()).not.toContain('Class Teacher');
    expect(asked.filter(u => u.includes('my-classes'))).toHaveLength(0);
  });
});

const host = (id: string) => StyleSheet.flatten(tree.root.find(n => n.props.testID === id && typeof n.type === 'string').props.style);

describe('Android\u2019s own buttons', () => {
  it('keep a plain strip of their own under a page, and the bar stands above it', async () => {
    await openHome({});
    expect(host('nav-area')).toMatchObject({ height: 48, bottom: 0, backgroundColor: '#ffffff' });

    await act(async () => tree.unmount());
    await act(async () => {
      tree = ReactTestRenderer.create(<BottomBar items={[{ key: 'home', label: 'Home', icon: 'home' }]} active="home" onSelect={jest.fn()} />);
    });
    expect(host('bottom-bar')).toMatchObject({ bottom: 48 });
  });
});

describe('a window from the bottom', () => {
  it('stops above Android\u2019s buttons, with the same plain strip under it', async () => {
    await act(async () => {
      tree = ReactTestRenderer.create(
        <SheetWindow title="Topics" onClose={jest.fn()}>
          <Text>Chapter 1</Text>
        </SheetWindow>,
      );
    });
    expect(host('keyboard-room')).toMatchObject({ paddingBottom: 48 });
    expect(host('nav-area')).toMatchObject({ height: 48, backgroundColor: '#ffffff' });
  });
});

describe('the bottom bar', () => {
  const ITEMS = [
    { key: 'home', label: 'Home', icon: 'home' },
    { key: 'chat', label: 'Chat', icon: 'chat' },
    { key: 'more', label: 'More', icon: 'grid' },
  ] as const;

  const tab = (label: string) => tree.root.find(n => n.props.accessibilityLabel === label && typeof n.props.onPress === 'function');
  const circled = () => tree.root.find(n => n.props.testID === 'bar-circle' && typeof n.type === 'string').findAllByType(Icon)[0].props.name;

  it('holds the open tab’s icon in a circle above the bar, and a tap opens another', async () => {
    const onSelect = jest.fn();
    await act(async () => {
      tree = ReactTestRenderer.create(<BottomBar items={ITEMS} active="home" onSelect={onSelect} />);
    });
    expect(circled()).toBe('home');
    expect(tab('Home').props.accessibilityState).toEqual({ selected: true });
    expect(words()).toBe('Home\nChat\nMore');

    await act(async () => tab('Chat').props.onPress());
    expect(onSelect).toHaveBeenCalledWith('chat');
    await act(async () => tree.update(<BottomBar items={ITEMS} active="chat" onSelect={onSelect} />));
    expect(circled()).toBe('chat');
    expect(tab('Chat').props.accessibilityState).toEqual({ selected: true });
  });
});
