import dotenv from "dotenv";
import { readAppEnvironment } from "./appEnvironment";
import { readFileStorage } from "./fileStorage";

dotenv.config();

function required(name: string, fallback?: string): string {
  const value = process.env[name] ?? fallback;
  if (value === undefined || value === "") {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

function positiveInt(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) throw new Error(`${name} must be a positive integer`);
  return n;
}

const DEV_ONLY_ACCESS_SECRET = "dev-only-insecure-access-secret-change-me";
const DEV_ONLY_REFRESH_SECRET = "dev-only-insecure-refresh-secret-change-me";

// Fail closed: only an explicit "development" or "test" relaxes anything. A server that forgot to set
// NODE_ENV (or mistyped it) is treated as production, so it can never run on the placeholder secrets.
const nodeEnv = process.env.NODE_ENV ?? "production";
const isProduction = nodeEnv !== "development" && nodeEnv !== "test";

export const env = {
  port: positiveInt("PORT", 5000),
  nodeEnv,
  isProduction,
  // Which copy this is (local, test, production); its database is marked with it (config/appEnvironment.ts).
  appEnv: readAppEnvironment(process.env.APP_ENV, isProduction),
  appName: process.env.APP_NAME ?? "EduCentrex",
  /** Where people are told to write for help; replies to the app's emails go here too. */
  supportEmail: process.env.SUPPORT_EMAIL || "support@alphatechnoit.com",
  /** The company's business address, printed on the subscription receipt. */
  contactEmail: process.env.CONTACT_EMAIL || "contact@alphatechnoit.com",
  // Subscription payments have no gateway yet: "Pay" marks the order paid with no money. On by itself only in development and tests; a live
  // server must ask for it, or any school could cover itself for free.
  paymentTestMode: !isProduction || process.env.PAYMENT_TEST_MODE === "true",
  // Razorpay for the subscription (docs/subscription.md). With the key id and secret set, payments go through Razorpay (test keys `rzp_test_...` move no
  // money); the webhook secret is the one typed in Razorpay's Webhooks page, and lets a payment count even when the browser closed in between.
  razorpay: {
    keyId: process.env.RAZORPAY_KEY_ID ?? "",
    keySecret: process.env.RAZORPAY_KEY_SECRET ?? "",
    webhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET ?? "",
  },
  // First entry is the public URL of the web app, used to build links in emails (the React app: 5173 in development).
  clientUrls: (process.env.CLIENT_URL ?? "http://localhost:5173")
    .split(",")
    .map((url) => url.trim())
    .filter(Boolean),
  mongodbUri: required("MONGODB_URI", "mongodb://127.0.0.1:27017/school_erp"),
  // Optional, for `mongodb+srv://` only: DNS servers Node should use to resolve the SRV records.
  mongoDnsServers: (process.env.MONGO_DNS_SERVERS ?? "")
    .split(",")
    .map((server) => server.trim())
    .filter(Boolean),

  jwtSecret: required("JWT_SECRET", DEV_ONLY_ACCESS_SECRET),
  accessTokenExpiresIn: process.env.ACCESS_TOKEN_EXPIRES_IN ?? "15m",
  refreshTokenSecret: required("REFRESH_TOKEN_SECRET", DEV_ONLY_REFRESH_SECRET),
  refreshTokenExpiresIn: process.env.REFRESH_TOKEN_EXPIRES_IN ?? "30d",
  // An already-rotated refresh token presented again within this window is a double tab or a retry
  // after a lost response, not theft: it gets the same new token back instead of ending the session.
  refreshReuseGraceSeconds: positiveInt("REFRESH_REUSE_GRACE_SECONDS", 20),
  passwordResetTtlMinutes: positiveInt("PASSWORD_RESET_TTL_MINUTES", 15),
  inviteTokenTtlHours: positiveInt("INVITE_TOKEN_TTL_HOURS", 72),
  signupTokenTtlHours: positiveInt("SIGNUP_TOKEN_TTL_HOURS", 24),

  loginRateLimitMax: positiveInt("LOGIN_RATE_LIMIT_MAX", 20),

  smtp: {
    host: process.env.SMTP_HOST ?? "",
    port: positiveInt("SMTP_PORT", 465),
    user: process.env.SMTP_USER ?? "",
    pass: process.env.SMTP_PASS ?? "",
    from: process.env.SMTP_FROM ?? "",
  },
  // Brevo's HTTP API, for hosts that block outgoing SMTP ports (Render's free instances do). When set, it is used
  // instead of SMTP; the sender is SMTP_FROM, which must be a sender verified in Brevo.
  brevoApiKey: process.env.BREVO_API_KEY ?? "",

  // "Sign in with Google": the OAuth client ID of the web app (public). Empty = Google sign-in is off.
  googleClientId: (process.env.GOOGLE_CLIENT_ID ?? "").trim(),
  // Cloudflare Turnstile (captcha) on login, sign-up and forgot password. Empty = no captcha.
  turnstileSecretKey: (process.env.TURNSTILE_SECRET_KEY ?? "").trim(),
  // The staff mobile app cannot show the captcha, so it sends this key instead (the `x-app-key` header, built into the app: school_mob_app
  // APP_CLIENT_KEY). Set it only after the app versions that send it are out: from then on a request with no Origin and no key gets the
  // captcha like a browser does. Empty = a request with no Origin passes (middleware/captcha.ts).
  appClientKey: (process.env.APP_CLIENT_KEY ?? "").trim(),

  // Uploaded files: in MongoDB ("db", the default) or in a private Cloudflare R2 bucket ("r2") (docs/file-storage.md).
  files: readFileStorage(process.env, nodeEnv === "test"),

  // WhatsApp (Meta Cloud API): the codes the parent app signs in with go out on an approved AUTHENTICATION template with a "Copy code" button.
  whatsapp: {
    accessToken: process.env.WHATSAPP_ACCESS_TOKEN ?? "",
    phoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID ?? "",
    apiVersion: process.env.WHATSAPP_API_VERSION || "v25.0",
    otpTemplate: process.env.WHATSAPP_TEMPLATE_OTP || "otp_verification",
    languageCode: process.env.WHATSAPP_LANGUAGE_CODE || "en",
  },

  // Phone push (Firebase Cloud Messaging): the Firebase Admin service-account key of the Firebase project, as JSON or as base64 of that JSON
  // (FIREBASE_SERVICE_ACCOUNT_BASE64 is easier to keep in a host's env page). Empty = no phone push; the bell and the socket work as before.
  firebaseServiceAccount: (process.env.FIREBASE_SERVICE_ACCOUNT_BASE64 ?? "").trim() || (process.env.FIREBASE_SERVICE_ACCOUNT ?? "").trim(),

  // For trying the parent app before WhatsApp is set up: these 6 digits are then the code of every registered parent and nothing is sent.
  // Never used on a live server (ParentAuthService.sendCode).
  parentTestOtp: /^\d{6}$/.test(process.env.PARENT_TEST_OTP ?? "") ? String(process.env.PARENT_TEST_OTP) : "",

  // For the Play Store / App Store reviewer, who cannot receive our WhatsApp: ONE made-up parent number (of the demo school) whose code is
  // always PARENT_REVIEW_OTP, on the live server too. Nothing is sent and the code is never in an answer. Both must be set; empty = off.
  parentReview: {
    mobile: /^\d{10}$/.test(process.env.PARENT_REVIEW_MOBILE ?? "") ? String(process.env.PARENT_REVIEW_MOBILE) : "",
    otp: /^\d{6}$/.test(process.env.PARENT_REVIEW_OTP ?? "") ? String(process.env.PARENT_REVIEW_OTP) : "",
  },
};

export const isSmtpConfigured = Boolean(env.smtp.host && env.smtp.user && env.smtp.pass);
export const isEmailConfigured = Boolean(env.brevoApiKey) || isSmtpConfigured;

// Refuse to boot in production with the placeholder secrets: a public default
// would let anyone forge a valid session token.
if (env.isProduction) {
  if (env.jwtSecret === DEV_ONLY_ACCESS_SECRET || env.refreshTokenSecret === DEV_ONLY_REFRESH_SECRET) {
    throw new Error(
      `JWT_SECRET and REFRESH_TOKEN_SECRET must be set to strong, unique values (NODE_ENV is "${nodeEnv}", which is treated as production; use NODE_ENV=development for local work).`
    );
  }
  if (env.jwtSecret === env.refreshTokenSecret) {
    throw new Error("JWT_SECRET and REFRESH_TOKEN_SECRET must be different.");
  }
}

/** Super admin credentials come from the environment and are only read by the seed script. */
export function getSuperAdminEnv() {
  return {
    name: process.env.SUPER_ADMIN_NAME ?? "Super Admin",
    email: required("SUPER_ADMIN_EMAIL").trim().toLowerCase(),
    password: required("SUPER_ADMIN_PASSWORD"),
  };
}
