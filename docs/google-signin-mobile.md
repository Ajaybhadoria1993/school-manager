# "Continue with Google" in the staff app

The staff app (`school_mob_app`) signs in with Google the same way the website does: the phone gets a Google **ID token**, the app sends it to
`POST /api/v1/auth/google`, and the server (see `google-signin-captcha.md`) matches the verified email to an account that already exists. A parent
or an unknown email is refused. There is no Google sign-up in the app (a school registers on the website).

## Pieces

- `src/features/auth/google.ts`: opens the Google account list and returns the token (or `null` if the person closes it).
- `authApi.googleLogin` / `useSession.signInWithGoogle`: same checks as the password sign-in (staff roles only, school must be approved).
- `.env`: `GOOGLE_CLIENT_ID` = the **Web application** OAuth client ID. It is the same value as the server's `GOOGLE_CLIENT_ID` (public). The
  server accepts only tokens made for that client. Empty = the button says Google sign-in is not set up.
- Library: `@react-native-google-signin/google-signin` (native: rebuild the app after adding it).

## Google Cloud (one time, project of the web client)

The sign-in fails with "Google sign-in did not work" (developer error 10) unless the project has an **Android** OAuth client:

1. Google Cloud console > APIs & Services > Credentials > Create credentials > OAuth client ID > **Android**.
2. Package name: `com.educentrex.school`.
3. SHA-1 certificate fingerprint. An Android client takes ONE fingerprint, so make one client per key, all for the same package:
   - the **upload key** (builds you install yourself): see the keystore folder of the Play Store package,
   - the **Play app signing key** (what Play Store users get): Play Console > Test and release > App integrity > App signing > "SHA-1 certificate fingerprint",
   - the debug key, for development builds.
4. Nothing else to copy into the app: the app only needs the Web client ID. Changes can take a few minutes to start working.

The OAuth consent screen must be published (or the tester's Gmail added as a test user) for accounts outside the project.

## Test

`__tests__/googlecredential.test.ts`, `loginpage.test.tsx`, `session.test.tsx`. On a phone: tap Continue with Google, pick a Gmail that is a staff
login at a school; a Gmail with no account shows "No account uses this Google email".
