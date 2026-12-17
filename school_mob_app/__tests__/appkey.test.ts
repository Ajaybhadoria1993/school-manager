import { AxiosError, type InternalAxiosRequestConfig } from 'axios';

/** The build's APP_CLIENT_KEY goes to the server in `x-app-key` on every client, and a build without one sends no such header. */

function lastCall(client: { defaults: { adapter?: unknown } }) {
  const calls: InternalAxiosRequestConfig[] = [];
  client.defaults.adapter = async (config: InternalAxiosRequestConfig) => {
    calls.push(config);
    const response = { data: {}, status: 200, statusText: '', headers: {}, config };
    if (response.status >= 400) {
      throw new AxiosError('failed', 'ERR', config, null, response);
    }
    return response;
  };
  return calls;
}

describe('x-app-key', () => {
  afterEach(() => {
    jest.resetModules();
    jest.dontMock('react-native-config');
  });

  it('is sent by every client when the build has a key', async () => {
    jest.doMock('react-native-config', () => ({
      __esModule: true,
      default: { APP_CLIENT_KEY: '  app-key-123  ' },
    }));
    const { api, authedApi, refreshApi } = require('@/core/network/apiClient');
    for (const client of [api, authedApi, refreshApi]) {
      const calls = lastCall(client);
      await client.post('/auth/login', {});
      expect(calls[0].headers['x-app-key']).toBe('app-key-123');
    }
  });

  it('is left out when the build has none', async () => {
    jest.doMock('react-native-config', () => ({ __esModule: true, default: {} }));
    const { api } = require('@/core/network/apiClient');
    const calls = lastCall(api);
    await api.post('/auth/login', {});
    expect(calls[0].headers['x-app-key']).toBeUndefined();
  });
});
