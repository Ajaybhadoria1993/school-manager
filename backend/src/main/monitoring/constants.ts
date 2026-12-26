/** What a kept log is about (the super admin's School health, docs/school-health.md). */
export const LOG_KINDS = ["error", "message", "payment", "activity"] as const;
export type LogKind = (typeof LOG_KINDS)[number];

/** `reportError` sources that are a message that did not go out (WhatsApp, phone push, reminders, the staff report, greetings). */
export const MESSAGE_SOURCES = ["whatsapp", "push", "notifications", "reminders", "feeReminders", "staffReport", "festival", "national", "invite"];
/** `reportError` sources that are about the school's payment for the software. */
export const PAYMENT_SOURCES = ["razorpay", "subscriptionDuplicate", "extraStudents"];

/** A school nobody of which has signed in for this many days is worth a look. */
export const NO_LOGIN_DAYS = 7;
/** This many wrong passwords on one account in one day is worth a look. */
export const WRONG_PASSWORD_ALERT = 5;
/** How far back the School health table counts the logs. */
export const HEALTH_DAYS = 7;
/** Logs shown in one page of the list. */
export const LOG_PAGE = 50;
