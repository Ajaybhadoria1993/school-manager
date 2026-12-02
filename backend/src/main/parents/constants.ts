/** The parent app's sign-in code, the same limits as Medi Arogya's. */
export const OTP = {
  /** How long a code works, and then how long the choice of a school stays open. */
  ttlSeconds: 10 * 60,
  /** The wait before another code can be asked for. */
  resendAfterSeconds: 60,
  /** Codes a number can ask for in one window. */
  sendsPerWindow: 5,
  windowSeconds: 10 * 60,
  /** Wrong tries before a code stops working (a 6 digit code must not be guessable). */
  maxAttempts: 5,
} as const;
