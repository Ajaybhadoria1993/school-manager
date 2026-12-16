/** The login page as the owner's design (2026-12-11): the brand with its line, the card, and the Google button. */
import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { useSession } from '@/core/session/sessionStore';
import { LoginScreen } from '@/features/auth/ui/LoginScreen';

jest.mock('@/navigation/routes', () => ({
  useRootNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
}));

let tree: ReactTestRenderer.ReactTestRenderer;
const signIn = jest.fn();
const signInWithGoogle = jest.fn();
const mockGoogleCredential = jest.fn();

jest.mock('@/features/auth/google', () => ({
  googleCredential: () => mockGoogleCredential(),
}));

beforeEach(async () => {
  signIn.mockReset();
  signInWithGoogle.mockReset();
  mockGoogleCredential.mockReset();
  useSession.setState({ notice: null, signIn, signInWithGoogle });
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

const googleButton = () =>
  tree.root
    .findAll(
      n =>
        n.props.accessibilityLabel === 'Continue with Google' &&
        typeof n.props.onPress === 'function',
    )
    .at(0)!;

it('Continue with Google signs in with the token Google gave', async () => {
  mockGoogleCredential.mockResolvedValue('google-id-token');
  await act(async () => googleButton().props.onPress());
  expect(signInWithGoogle).toHaveBeenCalledWith('google-id-token');
  expect(signIn).not.toHaveBeenCalled();
});

it('does nothing when the person closes the Google account list', async () => {
  mockGoogleCredential.mockResolvedValue(null);
  await act(async () => googleButton().props.onPress());
  expect(signInWithGoogle).not.toHaveBeenCalled();
  expect(text()).not.toContain('did not work');
});

it('says why Google sign-in did not work', async () => {
  mockGoogleCredential.mockResolvedValue('google-id-token');
  signInWithGoogle.mockRejectedValue(
    new Error('No account uses this Google email.'),
  );
  await act(async () => googleButton().props.onPress());
  expect(text()).toContain('No account uses this Google email.');
});

it('says so when Google sign-in is not set up in this build', async () => {
  mockGoogleCredential.mockRejectedValue(new Error('Google sign-in is not set up'));
  await act(async () => googleButton().props.onPress());
  expect(text()).toContain('Google sign-in is not set up');
  expect(signInWithGoogle).not.toHaveBeenCalled();
});
