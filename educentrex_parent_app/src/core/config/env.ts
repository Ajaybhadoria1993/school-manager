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

/**
 * Google Maps key for the bus map (from `.env` at build time). Empty = the bus screen says the map is unavailable. It is a browser-style key (the
 * map is a web view), so restrict it in the Google Cloud console to the school server's address, never leave it open.
 */
export const mapsKey: string = (Config?.GOOGLE_MAPS_KEY ?? '').trim();
/**
 * The Android phone map's key (Maps SDK for Android: no charge per use). A different key from the one above: restrict it in the Google Cloud console to
 * "Android apps" (package com.educentrex.parent and the app's SHA-1), never to websites. Empty = the Android bus screen says the map is unavailable.
 */
export const mapsAndroidKey: string = (
  Config?.GOOGLE_MAPS_ANDROID_KEY ?? ''
).trim();
/** A Cloud Map ID (free to make in the Google Cloud console); "DEMO_MAP_ID" only for trials. */
export const mapsId: string =
  (Config?.GOOGLE_MAP_ID ?? '').trim() || 'DEMO_MAP_ID';
