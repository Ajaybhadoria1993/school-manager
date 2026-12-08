/**
 * Events and functions (2026-12-07, owner: "Event & Function ka tab banao: school mein koi program ho to bata payein, aur uski fees ho to wahan
 * likhein, kyunki ye school fees ka hissa nahi hai; annual function mein per student 500 rupaye... ise school fees se alag rakhna"). docs/events.md.
 *
 * An event is for the whole school or some classes, may ask a sum of each child (only the office takes it: no parent app yet), and is either
 * for every child of those classes (`compulsory`) or for those whose parents say yes (`optional`). Its money is never part of Fees.
 */

export const PARTICIPATION = ["compulsory", "optional"] as const;
export type Participation = (typeof PARTICIPATION)[number];

export const EVENT_PAY_MODES = ["cash", "upi", "cheque", "bank_transfer", "card", "online"] as const;
export type EventPayMode = (typeof EVENT_PAY_MODES)[number];
/** A cheque and a bank transfer are written down by their number. */
export const MODES_NEEDING_REFERENCE: readonly EventPayMode[] = ["cheque", "bank_transfer"];
export const MODE_NAMES: Record<EventPayMode, string> = { cash: "Cash", upi: "UPI", cheque: "Cheque", bank_transfer: "Bank transfer", card: "Card", online: "Online" };

export const MAX_EVENT_TITLE = 80;
export const MAX_EVENT_NOTE = 500;
export const MAX_EVENT_DAYS = 31;
export const MAX_CHARGE = 100_000;
export const MAX_REFERENCE = 40;
export const MAX_PAY_NOTE = 200;
export const MAX_REASON = 300;

/** Who may look, take the money (and say who joins), and make the events: the school admin and the principal always. */
export const EVENT_SEE = ["events.view", "events.collect", "events.manage"] as const;
export const EVENT_COLLECT = ["events.collect"] as const;
export const EVENT_MANAGE = ["events.manage"] as const;
