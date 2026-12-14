/**
 * Which backend the app talks to. Values come from `.env` at BUILD time
 * (react-native-config): rebuild the app after changing them.
 */
import Config from 'react-native-config';

export type AppEnv = 'local' | 'staging' | 'production';

export interface EnvValues {
  appEnv: AppEnv;
  /** Server origin without a trailing slash: "http://10.0.2.2:5000". */
  origin: string;
}

/** The Android emulator reaches this computer at 10.0.2.2. */
const LOCAL_DEFAULT = 'http://10.0.2.2:5000';

export function resolveEnv(values: {
  APP_ENV?: string;
  LOCAL_ORIGIN?: string;
  SERVER_ORIGIN?: string;
}): EnvValues {
  const asked = values.APP_ENV?.trim().toLowerCase();
  const appEnv: AppEnv =
    asked === 'staging' || asked === 'production' ? asked : 'local';
  const raw =
    appEnv === 'local'
      ? values.LOCAL_ORIGIN?.trim() || LOCAL_DEFAULT
      : values.SERVER_ORIGIN?.trim() ?? '';
  const origin = raw.replace(/\/+$/, '');
  // A shipped app never talks over plain http.
  if (appEnv !== 'local' && !origin.startsWith('https://')) {
    throw new Error(`SERVER_ORIGIN must be an https address for ${appEnv}`);
  }
  return { appEnv, origin };
}

export const env = resolveEnv(Config ?? {});
