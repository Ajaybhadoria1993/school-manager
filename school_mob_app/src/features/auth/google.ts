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
    const response = await GoogleSignin.signIn();
    if (!isSuccessResponse(response)) {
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
      if (e.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) {
        throw new Error(NO_PLAY_SERVICES);
      }
      throw new Error(GOOGLE_FAILED);
    }
    throw e;
  }
}
