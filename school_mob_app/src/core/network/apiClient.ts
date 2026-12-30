/**
 * The app's HTTP clients.
 *
 *  - `api`       no sign-in (login, forgot password)
 *  - `authedApi` sends `Bearer <access token>`. A 401 triggers ONE shared
 *    refresh-token exchange and a single retry; if the server refuses the
 *    refresh token the session ends. A refresh that could not reach the server
 *    keeps the session. A closed account or suspended school ends it at once.
 *    A 403 for a missing permission just fails the request.
 *  - every client sends `x-app-version` and, when the build has one, `x-app-key` (the server then skips the captcha for this app); the chosen board/branch goes as
 *    `X-School-Medium`, this app's socket as `X-Socket-Id`.
 */
import axios, {
  type AxiosInstance,
  type AxiosRequestConfig,
  type InternalAxiosRequestConfig,
} from 'axios';
import DeviceInfo from 'react-native-device-info';
import { appClientKey } from '@/core/config/env';
import { ApiException } from './apiException';
import { ApiEndpoints } from './endpoints';
import { redactSensitive } from './redact';
import { requestContext } from './requestContext';
import { tokenStorage } from '@/core/session/tokenStorage';

const TIMEOUT_MS = 30_000;

/** Why the app signed the person out by itself. */
/**
 * `replaced`: the same login was opened on another device, so this one was signed out (2026-12-28). `reset`: the school used Reset login
 * (2026-12-29).
 */
export type SessionEndReason =
  | 'expired'
  | 'disabled'
  | 'school'
  | 'replaced'
  | 'reset';

/** The refusal codes of a refresh that end the session for a reason the sign-in page names. */
const REFUSED_FOR: Record<string, SessionEndReason> = {
  SESSION_REPLACED: 'replaced',
  LOGIN_RESET: 'reset',
};

const baseConfig: AxiosRequestConfig = {
  baseURL: ApiEndpoints.baseUrl,
  timeout: TIMEOUT_MS,
  headers: { 'Content-Type': 'application/json' },
};

function addCommonHeaders(instance: AxiosInstance) {
  instance.interceptors.request.use(config => {
    try {
      config.headers['x-app-version'] = DeviceInfo.getVersion();
    } catch {
      // Informational only; never block a request over it.
    }
    if (appClientKey) {
      config.headers['x-app-key'] = appClientKey;
    }
    return config;
  });
}

/** Debug builds only, with secrets blanked. */
function addLog(instance: AxiosInstance) {
  if (!__DEV__ || process.env.NODE_ENV === 'test') {
    return;
  }
  instance.interceptors.request.use(config => {
    console.log(
      `➡️ ${(config.method ?? 'get').toUpperCase()} ${config.url}`,
      redactSensitive(config.data) ?? '',
    );
    return config;
  });
  instance.interceptors.response.use(
    response => {
      console.log(`✅ ${response.status} ${response.config.url}`);
      return response;
    },
    (error: unknown) => {
      if (axios.isAxiosError(error)) {
        console.log(
          `❌ ${error.response?.status ?? error.code} ${error.config?.url}`,
          redactSensitive(error.response?.data) ?? '',
        );
      }
      return Promise.reject(error);
    },
  );
}

export const api = axios.create(baseConfig);
export const authedApi = axios.create(baseConfig);
/** For the refresh call itself: no auth interceptors. */
export const refreshApi = axios.create(baseConfig);

addCommonHeaders(api);
addCommonHeaders(authedApi);
addCommonHeaders(refreshApi);

let onSessionEnded: ((reason: SessionEndReason) => void) | null = null;
let onTokenRefreshed: ((accessToken: string) => void) | null = null;

/** The session layer registers here (avoids an import cycle). */
export function setSessionEndedHandler(
  handler: (reason: SessionEndReason) => void,
) {
  onSessionEnded = handler;
}

export function setTokenRefreshedHandler(
  handler: (accessToken: string) => void,
) {
  onTokenRefreshed = handler;
}

export type RefreshOutcome =
  | { kind: 'ok'; accessToken: string }
  /** The server said no: sign out, saying `reason` when the server gave one. */
  | { kind: 'refused'; reason?: SessionEndReason }
  /** No answer from the server: keep the session, try later. */
  | { kind: 'unreachable' };

let refreshPromise: Promise<RefreshOutcome> | null = null;

async function exchange(): Promise<RefreshOutcome> {
  const refreshToken = await tokenStorage.readRefreshToken();
  if (!refreshToken) {
    return { kind: 'refused' };
  }
  try {
    const res = await refreshApi.post(ApiEndpoints.refreshToken, {
      refreshToken,
    });
    const data = (
      res.data as { data?: { accessToken?: unknown; refreshToken?: unknown } }
    ).data;
    if (typeof data?.accessToken !== 'string') {
      return { kind: 'unreachable' };
    }
    await tokenStorage.writeTokens(
      data.accessToken,
      typeof data.refreshToken === 'string' ? data.refreshToken : null,
    );
    onTokenRefreshed?.(data.accessToken);
    return { kind: 'ok', accessToken: data.accessToken };
  } catch (e) {
    const status = axios.isAxiosError(e) ? e.response?.status : undefined;
    return status === 401 || status === 403 || status === 400
      ? { kind: 'refused', reason: REFUSED_FOR[errorCode(e) ?? ''] }
      : { kind: 'unreachable' };
  }
}

/** The server rotates refresh tokens, so only one exchange may run at a time. */
export function refreshSession(): Promise<RefreshOutcome> {
  refreshPromise ??= exchange().finally(() => {
    refreshPromise = null;
  });
  return refreshPromise;
}

async function endSession(reason: SessionEndReason) {
  await tokenStorage.delete();
  onSessionEnded?.(reason);
}

authedApi.interceptors.request.use(async config => {
  const token = await tokenStorage.readAccessToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  const medium = requestContext.mediumId;
  if (medium) {
    config.headers['X-School-Medium'] = medium;
  }
  const socketId = requestContext.socketId;
  if (socketId) {
    config.headers['X-Socket-Id'] = socketId;
  }
  return config;
});

type Retriable = InternalAxiosRequestConfig & { retried?: boolean };

authedApi.interceptors.response.use(undefined, async (error: unknown) => {
  if (!axios.isAxiosError(error) || !error.config) {
    throw error;
  }
  const status = error.response?.status;
  const code = errorCode(error);

  if (status === 403) {
    if (code === 'ACCOUNT_DISABLED') {
      await endSession('disabled');
    } else if (code?.startsWith('TENANT_')) {
      await endSession('school');
    }
    throw error;
  }
  if (status !== 401) {
    throw error;
  }

  const config = error.config as Retriable;
  if (config.retried) {
    await endSession('expired');
    throw error;
  }
  const outcome = await refreshSession();
  if (outcome.kind === 'refused') {
    await endSession(outcome.reason ?? 'expired');
    throw error;
  }
  if (outcome.kind === 'unreachable') {
    throw error;
  }
  config.retried = true;
  return authedApi.request(config);
});

addLog(api);
addLog(authedApi);

// ── Messages and retry ─────────────────────────────────────────────────────

export function errorCode(e: unknown): string | undefined {
  if (e instanceof ApiException) {
    return e.code;
  }
  if (!axios.isAxiosError(e)) {
    return undefined;
  }
  const code = (e.response?.data as { code?: unknown } | undefined)?.code;
  return typeof code === 'string' ? code : undefined;
}

/** Any caught error as one line a person can read. */
export function apiErrorMessage(e: unknown): string {
  if (axios.isAxiosError(e)) {
    const message = (e.response?.data as { message?: unknown } | undefined)
      ?.message;
    if (typeof message === 'string' && message.trim()) {
      // The general line for a refused box says nothing: the box's own reason does.
      const details = (e.response?.data as { details?: unknown } | undefined)
        ?.details;
      const reason = Array.isArray(details)
        ? (details[0] as { message?: unknown } | undefined)?.message
        : undefined;
      const general = /^(Invalid request data|Validation failed)$/.test(
        message.trim(),
      );
      return general && typeof reason === 'string' && reason
        ? reason
        : message.trim();
    }
    if (e.code === 'ECONNABORTED' || e.code === 'ETIMEDOUT') {
      return 'Connection timed out. Please try again.';
    }
    if (e.response) {
      return `Server error (${e.response.status}). Please try again.`;
    }
    return 'Could not reach the server. Check your internet.';
  }
  if (e instanceof Error && e.message.trim()) {
    return e.message.trim();
  }
  return 'Something went wrong.';
}

/** Wait before reading again, in ms (2s, 4s); null: do not. A 4xx never changes by asking again. */
export function apiRetryDelay(
  retryCount: number,
  error: unknown,
): number | null {
  if (retryCount >= 2 || error instanceof ApiException) {
    return null;
  }
  if (axios.isAxiosError(error)) {
    const status = error.response?.status;
    if (status != null && status >= 400 && status < 500) {
      return null;
    }
  }
  return 2 ** (retryCount + 1) * 1000;
}

/** The `data` of the server's `{ success, data }` answer. */
export function unwrap<T>(body: unknown): T {
  const envelope = body as { success?: boolean; data?: T } | null;
  if (!envelope || envelope.success !== true || envelope.data === undefined) {
    throw new ApiException('The server gave an unexpected answer.');
  }
  return envelope.data;
}
