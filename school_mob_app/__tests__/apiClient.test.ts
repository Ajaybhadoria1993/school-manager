import { AxiosError, type InternalAxiosRequestConfig } from 'axios';
import {
  apiRetryDelay,
  authedApi,
  refreshApi,
  setSessionEndedHandler,
} from '@/core/network/apiClient';
import { redactSensitive } from '@/core/network/redact';
import { tokenStorage } from '@/core/session/tokenStorage';

type Reply = { status: number; data?: unknown } | 'no-network';

/** A fake server for one client. */
function serve(
  client: typeof authedApi,
  answer: (config: InternalAxiosRequestConfig) => Reply,
) {
  const calls: InternalAxiosRequestConfig[] = [];
  client.defaults.adapter = async config => {
    calls.push(config);
    const reply = answer(config);
    if (reply === 'no-network') {
      throw new AxiosError('Network Error', 'ERR_NETWORK', config);
    }
    const response = {
      data: reply.data,
      status: reply.status,
      statusText: '',
      headers: {},
      config,
    };
    if (reply.status >= 400) {
      throw new AxiosError('failed', 'ERR', config, null, response);
    }
    return response;
  };
  return calls;
}

const tokenOf = (config: InternalAxiosRequestConfig) =>
  String(config.headers.Authorization);

const ended = jest.fn();

beforeEach(async () => {
  ended.mockClear();
  setSessionEndedHandler(ended);
  await tokenStorage.writeTokens('old', 'refresh-1');
});

/** Accepts only the new token. */
const expired = (config: InternalAxiosRequestConfig): Reply =>
  tokenOf(config) === 'Bearer new'
    ? { status: 200, data: { ok: true } }
    : { status: 401, data: { code: 'TOKEN_INVALID' } };

const rotated = {
  status: 200,
  data: { success: true, data: { accessToken: 'new', refreshToken: 'r-2' } },
};

describe('a signed-in request', () => {
  it('refreshes once for many 401s and sends each again', async () => {
    const calls = serve(authedApi, expired);
    const refreshes = serve(refreshApi, () => rotated);

    const [a, b] = await Promise.all([
      authedApi.get('/one'),
      authedApi.get('/two'),
    ]);

    expect([a.status, b.status]).toEqual([200, 200]);
    expect(refreshes).toHaveLength(1);
    expect(calls).toHaveLength(4);
    expect(await tokenStorage.readRefreshToken()).toBe('r-2');
    expect(ended).not.toHaveBeenCalled();
  });

  it('signs out when the server refuses the refresh token', async () => {
    serve(authedApi, expired);
    serve(refreshApi, () => ({ status: 401 }));

    await expect(authedApi.get('/one')).rejects.toBeTruthy();

    expect(ended).toHaveBeenCalledWith('expired');
    expect(await tokenStorage.readAccessToken()).toBeNull();
    expect(await tokenStorage.readRefreshToken()).toBeNull();
  });

  it('keeps the sign-in when the refresh cannot reach the server', async () => {
    serve(authedApi, expired);
    serve(refreshApi, () => 'no-network');

    await expect(authedApi.get('/one')).rejects.toBeTruthy();

    expect(ended).not.toHaveBeenCalled();
    expect(await tokenStorage.readRefreshToken()).toBe('refresh-1');
  });

  it('signs out at once when the account is switched off', async () => {
    serve(authedApi, () => ({
      status: 403,
      data: { code: 'ACCOUNT_DISABLED' },
    }));

    await expect(authedApi.get('/one')).rejects.toBeTruthy();

    expect(ended).toHaveBeenCalledWith('disabled');
    expect(await tokenStorage.readAccessToken()).toBeNull();
  });

  it('stays signed in when only a permission is missing', async () => {
    serve(authedApi, () => ({ status: 403, data: { code: 'FORBIDDEN' } }));

    await expect(authedApi.get('/one')).rejects.toBeTruthy();

    expect(ended).not.toHaveBeenCalled();
    expect(await tokenStorage.readAccessToken()).toBe('old');
  });
});

describe('retry and logs', () => {
  it('never asks again after a 4xx', () => {
    const notFound = new AxiosError('x', 'ERR', undefined, null, {
      status: 404,
    } as never);
    expect(apiRetryDelay(0, notFound)).toBeNull();
    expect(apiRetryDelay(0, new Error('down'))).toBe(2000);
    expect(apiRetryDelay(2, new Error('down'))).toBeNull();
  });

  it('blanks passwords and tokens', () => {
    expect(
      redactSensitive(
        JSON.stringify({
          identifier: 'a@b.com',
          password: 'secret',
          data: [{ accessToken: 't', refreshToken: 'r' }],
        }),
      ),
    ).toEqual({
      identifier: 'a@b.com',
      password: '<redacted>',
      data: [{ accessToken: '<redacted>', refreshToken: '<redacted>' }],
    });
  });
});
