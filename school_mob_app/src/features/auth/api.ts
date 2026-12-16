import { Platform } from 'react-native';
import { api, authedApi, refreshApi, unwrap } from '@/core/network/apiClient';
import { ApiEndpoints } from '@/core/network/endpoints';
import type { Me } from '@/core/session/types';

export interface Session extends Me {
  accessToken: string;
  refreshToken: string;
}

export const authApi = {
  async login(identifier: string, password: string): Promise<Session> {
    const res = await api.post(ApiEndpoints.login, {
      identifier,
      password,
      device: Platform.OS === 'ios' ? 'ios' : 'android',
    });
    return unwrap<Session>(res.data);
  },
  /** "Continue with Google": the server checks Google's token and matches its email to an existing account. */
  async googleLogin(credential: string): Promise<Session> {
    const res = await api.post(ApiEndpoints.googleLogin, {
      credential,
      device: Platform.OS === 'ios' ? 'ios' : 'android',
    });
    return unwrap<Session>(res.data);
  },
  async me(): Promise<Me> {
    const res = await authedApi.get(ApiEndpoints.me);
    return unwrap<Me>(res.data);
  },
  /** Ends this refresh token on the server. */
  async logout(refreshToken: string): Promise<void> {
    await refreshApi.post(ApiEndpoints.logout, { refreshToken });
  },
  async forgotPassword(email: string): Promise<{ ttlMinutes?: number }> {
    const res = await api.post(ApiEndpoints.forgotPassword, { email });
    return (res.data as { data?: { ttlMinutes?: number } }).data ?? {};
  },
};
