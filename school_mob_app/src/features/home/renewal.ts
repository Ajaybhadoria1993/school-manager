/**
 * The words of the subscription bars on the home page (the web's utils/subscription.ts renewalMessage and extraMessage). They only warn: nothing is
 * switched off. Paying is on the website (Razorpay), which the bar opens.
 */
import type { SessionSubscription } from '@/core/session/types';
import { longDay } from '@/core/utils/dates';
import { rupees as money } from '@/features/pages/format';

/** "Your free period ends on 4 Mar 2027 (6 days left)." and, once over, "... ended on ...". */
export function renewalMessage({
  plan,
  validTill,
  daysLeft,
}: Pick<SessionSubscription, 'plan' | 'validTill' | 'daysLeft'>): string {
  const what = plan === 'free' ? 'free period' : `${plan} subscription`;
  if (daysLeft < 0) {
    return `Your ${what} ended on ${longDay(validTill)}.`;
  }
  const days =
    daysLeft === 0
      ? 'today is the last day'
      : `${daysLeft} ${daysLeft === 1 ? 'day' : 'days'} left`;
  return `Your ${what} ends on ${longDay(validTill)} (${days}).`;
}

/** "5 students were added after your yearly plan was paid. Pay ₹590 for them by 9 Jan 2027." (and, once past, "... was due on ..."). */
export function extraMessage({
  students,
  amount,
  payBy,
  overdue,
}: NonNullable<SessionSubscription['extra']>): string {
  const who = `${students} ${students === 1 ? 'student was' : 'students were'} added after your yearly plan was paid.`;
  const them = students === 1 ? 'this student' : 'them';
  return overdue
    ? `${who} The ${money(amount)} for ${them} was due on ${longDay(payBy)}.`
    : `${who} Pay ${money(amount)} for ${them} by ${longDay(payBy)}.`;
}

/** The bars to show, red when the time is over or the 15 days to pay are; none for someone who does not pay. */
export function renewalBars(
  subscription: SessionSubscription | undefined,
  pays: boolean,
): { text: string; danger: boolean }[] {
  if (!pays || !subscription) {
    return [];
  }
  const bars: { text: string; danger: boolean }[] = [];
  if (subscription.warn) {
    bars.push({ text: renewalMessage(subscription), danger: subscription.daysLeft < 0 });
  }
  if (subscription.extra) {
    bars.push({ text: extraMessage(subscription.extra), danger: subscription.extra.overdue });
  }
  return bars;
}
