import { secureStorage } from '@/core/storage/secureStorage';

const ACCESS_KEY = 'auth_token';
const REFRESH_KEY = 'refresh_token';

export const tokenStorage = {
  readAccessToken: () => secureStorage.read(ACCESS_KEY),
  readRefreshToken: () => secureStorage.read(REFRESH_KEY),
  /** Access first; the refresh token only when the server sent one. */
  async writeTokens(
    accessToken: string,
    refreshToken?: string | null,
  ): Promise<void> {
    await secureStorage.write(ACCESS_KEY, accessToken);
    if (refreshToken != null) {
      await secureStorage.write(REFRESH_KEY, refreshToken);
    }
  },
  async delete(): Promise<void> {
    await secureStorage.delete(ACCESS_KEY);
    await secureStorage.delete(REFRESH_KEY);
  },
};
