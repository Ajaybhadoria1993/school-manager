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

it('gives null when the person closes the list after a while', async () => {
  const { googleCredential } = load('web-client');
  const now = jest.spyOn(Date, 'now');
  let t = 1000;
  now.mockImplementation(() => t);
  signIn.mockImplementation(async () => {
    t += 6000;
    return { type: 'cancelled', data: null };
  });
  await expect(googleCredential()).resolves.toBeNull();
  signIn.mockImplementation(async () => {
    t += 6000;
    throw { code: 'SIGN_IN_CANCELLED' };
  });
  await expect(googleCredential()).resolves.toBeNull();
  now.mockRestore();
});

it('says so when Google "cancels" at once, because the list never opened', async () => {
  const { googleCredential } = load('web-client');
  signIn.mockResolvedValue({ type: 'cancelled', data: null });
  await expect(googleCredential()).rejects.toThrow('could not open');
});

it('says what is wrong instead of failing silently', async () => {
  const { googleCredential } = load('web-client');
  signIn.mockResolvedValue({ type: 'success', data: { idToken: null } });
  await expect(googleCredential()).rejects.toThrow('did not work');
  signIn.mockRejectedValue({ code: '10' });
  await expect(googleCredential()).rejects.toThrow('error 10');
  signIn.mockRejectedValue({ code: '7' });
  await expect(googleCredential()).rejects.toThrow('(7)');
  hasPlayServices.mockRejectedValue({ code: 'PLAY_SERVICES_NOT_AVAILABLE' });
  await expect(googleCredential()).rejects.toThrow('Google Play services');
});

it('does not open Google when the build has no client ID', async () => {
  const { googleCredential } = load('');
  await expect(googleCredential()).rejects.toThrow('not set up');
  expect(signIn).not.toHaveBeenCalled();
});
