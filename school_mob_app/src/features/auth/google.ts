/**
 * "Continue with Google": asks Google (the phone's account picker) who the person is and returns the ID token the server checks.
 * Nothing is kept on the phone; the server matches the verified email to an account that already exists.
 */
import {
  GoogleSignin,
  isErrorWithCode,
  isSuccessResponse,
  statusCodes,
} from '@react-native-google-signin/google-signin';
import { googleClientId } from '@/core/config/env';

export const GOOGLE_NOT_SET_UP =
  'Google sign-in is not set up in this app yet. Sign in with your email and password.';
const GOOGLE_FAILED = 'Google sign-in did not work. Please try again.';
/**
 * Google reports "the person closed the list" and "Google refused to open it" (a key or client not set up yet, no Google account on the phone)
 * as the same answer. Someone who really closes the list takes a moment; an answer this fast means it never opened.
 */
const TOO_FAST_MS = 2000;
const NEVER_OPENED =
  'Google sign-in could not open. Check that this phone has a Google account and is online, then try again in a few minutes.';
const NO_PLAY_SERVICES =
  'Google Play services are missing or out of date on this phone. Update them, or sign in with your password.';

let configured = false;

/** The ID token for the account the person picks, or `null` when they close the picker. Throws an Error with a sentence to show. */
export async function googleCredential(): Promise<string | null> {
  if (!googleClientId) {
    throw new Error(GOOGLE_NOT_SET_UP);
  }
  if (!configured) {
    GoogleSignin.configure({ webClientId: googleClientId });
    configured = true;
  }
  try {
    await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    // Forget the last pick so the account list opens each time (a shared phone, or a wrong account chosen before).
    await GoogleSignin.signOut().catch(() => undefined);
    const started = Date.now();
    const response = await GoogleSignin.signIn();
    if (!isSuccessResponse(response)) {
      if (Date.now() - started < TOO_FAST_MS) {
        throw new Error(NEVER_OPENED);
      }
      return null;
    }
    const token = response.data.idToken;
    if (!token) {
      throw new Error(GOOGLE_FAILED);
    }
    return token;
  } catch (e) {
    if (isErrorWithCode(e)) {
      if (e.code === statusCodes.SIGN_IN_CANCELLED) {
        return null;
      }
      if (e.code === '10') {
        throw new Error(
          'Google sign-in is not set up for this app version yet (error 10). Please try again later.',
        );
      }
      if (e.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) {
        throw new Error(NO_PLAY_SERVICES);
      }
      throw new Error(`${GOOGLE_FAILED} (${String(e.code)})`);
    }
    throw e;
  }
}
