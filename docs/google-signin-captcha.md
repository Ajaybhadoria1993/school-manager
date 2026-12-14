# Google sign-in and captcha (web)

Both are off until their keys are set. Passwords, usernames and invitations work as before.

## Keys

| Where | Name | Value |
| :-- | :-- | :-- |
| Backend (`backend/.env`, Render) | `GOOGLE_CLIENT_ID` | Google OAuth client ID |
| Frontend (`FrontEnd-React/.env.local`, Vercel) | `VITE_GOOGLE_CLIENT_ID` | the same client ID |
| Backend | `TURNSTILE_SECRET_KEY` | Cloudflare Turnstile secret key |
| Frontend | `VITE_TURNSTILE_SITE_KEY` | Cloudflare Turnstile site key |

Set each pair together. A secret key without a site key stops every web login. Vercel reads `VITE_*` at build time: redeploy after a change.

### Google client ID

1. <https://console.cloud.google.com/apis/credentials> > Create credentials > OAuth client ID > **Web application**.
   (The first time, Google asks you to fill in the consent screen.)
2. **Authorized JavaScript origins**: `http://localhost:5173`, `http://localhost`, and the live web address.
3. No redirect URI and no client secret are needed.

### Turnstile keys

<https://dash.cloudflare.com> > Turnstile > Add widget. Hostnames: `localhost` and the live web domain.
For development only, Cloudflare's test keys always pass: site `1x00000000000000000000AA`, secret `1x0000000000000000000000000000000AA`.

## Staging (`stage.alphatechnoit.com`, Vercel; API on Render)

Turnstile widget **EduCentrex** (Cloudflare, hostnames `localhost` and `stage.alphatechnoit.com`), site key
`0x4AAAAAAGtyznNjxjumDJXv`. Add the live domain to it before going live.

Switch the captcha on in this order, or web login stops:

1. Deploy the code (backend and web).
2. Vercel: set `VITE_TURNSTILE_SITE_KEY` and redeploy.
3. Render: set `TURNSTILE_SECRET_KEY` (copy it from the widget's settings).

Google: app name **EduCentrex**, in the Cloud project with the ID `edushiksha` (an ID cannot be changed), Web client **EduCentrex Web**, origins `http://localhost:5173`, `http://localhost` and
`https://stage.alphatechnoit.com`. Client ID (public, set it in both places):
`524625285438-uuvje4p8bpblvfn625l9afq65if0tqgg.apps.googleusercontent.com`.
The consent screen is **External, in Testing**: publish it (Audience page) before real users sign in. Add the live domain to the origins.

## How it behaves

- **Sign in with Google** (`POST /auth/google`) signs in the existing account with that email. It creates nothing. A teacher or staff member
  whose invitation is pending is let in and the invitation is finished. Parents are refused, as on the password form.
- Only addresses Google vouches for are accepted: Gmail, or a Google Workspace domain. Others sign in with their password.
- **Sign up with Google** (`POST /auth/google/signup`) takes the school's name, creates the school and its administrator at once (no email
  link) and opens onboarding. The team still reviews the school. "Forgot password" gives that account a password.
- **Captcha** is on web login, sign-up and forgot password.
- **The mobile app has neither.** Login and forgot password accept a request with no `Origin` header without a captcha, because the app cannot
  show the widget. A script can also leave the header out, so there the captcha stops bots that drive a browser; the rate limiters stop
  the rest. Sign-up (web only) always needs it.

## Not built

Google sign-in in the mobile app, Microsoft sign-in, and per-school SAML / OIDC SSO.
