/** The login page as the owner's design (2026-12-11): the brand with its line, the card, and a Google button that does nothing yet. */
import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { useSession } from '@/core/session/sessionStore';
import { LoginScreen } from '@/features/auth/ui/LoginScreen';

jest.mock('@/navigation/routes', () => ({
  useRootNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
}));

let tree: ReactTestRenderer.ReactTestRenderer;
const signIn = jest.fn();

beforeEach(async () => {
  signIn.mockClear();
  useSession.setState({ notice: null, signIn });
  await act(async () => {
    tree = ReactTestRenderer.create(<LoginScreen />);
  });
});
afterEach(async () => {
  await act(async () => tree.unmount());
});

const text = () => JSON.stringify(tree.toJSON());

it('says what the app is and what to do', () => {
  for (const line of [
    'Your school, simplified',
    'Welcome back',
    'Sign in to continue to your school',
    'Enter email or username',
    'Enter your password',
    'Forgot password?',
    'Privacy Policy',
    'Terms of Service',
  ]) {
    expect(text()).toContain(line);
  }
});

it('has a Google button under Sign in that does nothing yet', async () => {
  const google = tree.root
    .findAll(
      n =>
        n.props.accessibilityLabel === 'Continue with Google' &&
        typeof n.props.onPress === 'function',
    )
    .at(0)!;
  expect(google).toBeDefined();
  await act(async () => google.props.onPress());
  expect(signIn).not.toHaveBeenCalled();
  expect(text()).not.toContain('Enter your email or username');
});
