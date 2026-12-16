/** features/auth/google.ts: what the phone's Google account picker answers, turned into a token, "closed" or a sentence. */
let signIn: jest.Mock;
let hasPlayServices: jest.Mock;
let configure: jest.Mock;

/** A fresh copy of the module (it remembers it has configured Google) with the client ID this build was made with. */
function load(clientId: string) {
  jest.resetModules();
  jest.doMock('@/core/config/env', () => ({ googleClientId: clientId }));
  const { GoogleSignin } = require('@react-native-google-signin/google-signin');
  signIn = GoogleSignin.signIn;
  hasPlayServices = GoogleSignin.hasPlayServices;
  configure = GoogleSignin.configure;
  signIn.mockReset();
  return require('@/features/auth/google') as typeof import('@/features/auth/google');
}

it('gives the ID token of the account the person picked', async () => {
  const { googleCredential } = load('web-client');
  signIn.mockResolvedValue({ type: 'success', data: { idToken: 'tok' } });
  await expect(googleCredential()).resolves.toBe('tok');
  expect(configure).toHaveBeenCalledWith({
    webClientId: 'web-client',
  });
});

it('gives null when the person closes the list', async () => {
  const { googleCredential } = load('web-client');
  signIn.mockResolvedValue({ type: 'cancelled', data: null });
  await expect(googleCredential()).resolves.toBeNull();
  signIn.mockRejectedValue({ code: 'SIGN_IN_CANCELLED' });
  await expect(googleCredential()).resolves.toBeNull();
});

it('says what is wrong instead of failing silently', async () => {
  const { googleCredential } = load('web-client');
  signIn.mockResolvedValue({ type: 'success', data: { idToken: null } });
  await expect(googleCredential()).rejects.toThrow('did not work');
  signIn.mockRejectedValue({ code: '10' });
  await expect(googleCredential()).rejects.toThrow('did not work');
  hasPlayServices.mockRejectedValue({ code: 'PLAY_SERVICES_NOT_AVAILABLE' });
  await expect(googleCredential()).rejects.toThrow('Google Play services');
});

it('does not open Google when the build has no client ID', async () => {
  const { googleCredential } = load('');
  await expect(googleCredential()).rejects.toThrow('not set up');
  expect(signIn).not.toHaveBeenCalled();
});
