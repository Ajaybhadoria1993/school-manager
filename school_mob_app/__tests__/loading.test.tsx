/** The EduShiksha picture while the app opens and while signing in (2026-12-10, the owner: assets/image/School_Mob_Loading.svg). */
import React from 'react';
import { ActivityIndicator, TextInput } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { useSession } from '@/core/session/sessionStore';
import { LoginScreen } from '@/features/auth/ui/LoginScreen';
import { SplashScreen } from '@/features/auth/ui/SplashScreen';

jest.mock('@/navigation/routes', () => ({
  useRootNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
}));

let tree: ReactTestRenderer.ReactTestRenderer;

const shows = (label: string) =>
  tree.root.findAll(n => n.props.accessibilityLabel === label).length > 0;
const type = async (label: string, text: string) => {
  const box = tree.root.findAll(
    n => n.props.accessibilityLabel === label && n.type === TextInput,
  )[0];
  await act(async () => box.props.onChangeText(text));
};
const signIn = async () => {
  const button = tree.root
    .findAll(
      n =>
        n.props.accessibilityLabel === 'Sign in' &&
        typeof n.props.onPress === 'function',
    )
    .at(0)!;
  await act(async () => button.props.onPress());
};

afterEach(async () => {
  await act(async () => tree.unmount());
});

it('shows the picture while the app opens, not a spinner', async () => {
  await act(async () => {
    tree = ReactTestRenderer.create(<SplashScreen />);
  });
  expect(shows('Loading')).toBe(true);
  expect(tree.root.findAllByType(ActivityIndicator)).toHaveLength(0);
});

it('shows the picture while signing in, and takes it away when the sign-in is refused', async () => {
  let refuse!: (reason: Error) => void;
  useSession.setState({
    notice: null,
    signIn: () =>
      new Promise<void>((_resolve, reject) => {
        refuse = reject;
      }),
  });
  await act(async () => {
    tree = ReactTestRenderer.create(<LoginScreen />);
  });
  await type('Email or username', 'desk@example.com');
  await type('Password', 'secret');
  expect(shows('Signing in')).toBe(false);
  await signIn();
  expect(shows('Signing in')).toBe(true);
  await act(async () => refuse(new Error('Wrong password')));
  expect(shows('Signing in')).toBe(false);
});
