import { Types } from "mongoose";
import { env } from "../../../config/env";
import { reportError } from "../../../utils/logger";
import { ALL_TENANTS } from "../../tenants/plugins/tenantScope";
import { DeviceToken, type DeviceApp } from "../models/DeviceToken";

/** What one phone is told: the words on the screen, and what the app needs to open the right page when it is tapped (all text). */
export interface PushMessage {
  token: string;
  title: string;
  body: string | null;
  data: Record<string, string>;
  /** A notification with the tag of one still in the phone's tray takes its place. */
  tag?: string;
}

/** `dead`: the token is no longer any phone's (the app was removed), so it is forgotten. */
export type PushOutcome = { ok: true } | { ok: false; dead: boolean; error: string };

export interface PushTransport {
  send(messages: PushMessage[]): Promise<PushOutcome[]>;
}

/** The notification channel the apps make at start (MainApplication); a channel of high importance is what rings with a banner. */
export const ANDROID_CHANNEL = "educentrex_default";

/** FCM takes 500 messages in a call. */
const BATCH = 500;

const DEAD_CODES = new Set(["messaging/registration-token-not-registered", "messaging/invalid-registration-token", "messaging/invalid-argument"]);

/** Half an emoji (a broken text somebody sent) becomes a plain sign: FCM refuses it with "invalid argument", which would read as a phone that is gone. */
const wellFormed = (text: string) => Buffer.from(text).toString();

let override: PushTransport | null | undefined;

/** The service-account key: the JSON itself, or base64 of it. Null when it is not set or not readable (logged once). */
function readKey(raw: string): Record<string, unknown> | null {
  const text = raw.trimStart().startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8");
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    reportError(new Error("FIREBASE_SERVICE_ACCOUNT(_BASE64) is not valid JSON; phone push is off"), { source: "push" });
    return null;
  }
}

let firebase: PushTransport | null | undefined;

/** Firebase Cloud Messaging through the Admin SDK; made on first use, so a server without a key never loads it. */
async function firebaseTransport(): Promise<PushTransport | null> {
  if (firebase !== undefined) return firebase;
  const key = env.firebaseServiceAccount ? readKey(env.firebaseServiceAccount) : null;
  if (!key) return (firebase = null);
  const { cert, initializeApp, getApps } = await import("firebase-admin/app");
  const { getMessaging } = await import("firebase-admin/messaging");
  const app = getApps()[0] ?? initializeApp({ credential: cert(key as Parameters<typeof cert>[0]) });
  const messaging = getMessaging(app);
  firebase = {
    async send(messages) {
      const outcomes: PushOutcome[] = [];
      for (let i = 0; i < messages.length; i += BATCH) {
        const part = messages.slice(i, i + BATCH);
        const res = await messaging.sendEach(
          part.map((m) => ({
            token: m.token,
            notification: { title: m.title, ...(m.body ? { body: m.body } : {}) },
            data: m.data,
            android: { priority: "high" as const, notification: { channelId: ANDROID_CHANNEL, ...(m.tag ? { tag: m.tag } : {}) } },
          }))
        );
        for (const r of res.responses) {
          if (r.success) outcomes.push({ ok: true });
          else {
            const code = r.error?.code ?? "unknown";
            outcomes.push({ ok: false, dead: DEAD_CODES.has(code), error: code });
          }
        }
      }
      return outcomes;
    },
  };
  return firebase;
}

async function transport(): Promise<PushTransport | null> {
  return override !== undefined ? override : firebaseTransport();
}

/** What the bell made for a person (INotification, as far as push needs it), or a chat message (chat/services/chat.service.ts). */
export interface PushSource {
  _id: Types.ObjectId;
  /** The school of the line, so a push that fails is kept under it (School health). */
  tenantId?: Types.ObjectId;
  userId: Types.ObjectId;
  kind: string;
  title: string;
  body: string | null;
  link: string | null;
  childId: Types.ObjectId | null;
  /** More for the app to open the right page with: who wrote a chat message. */
  extra?: Record<string, string>;
  tag?: string;
}

/**
 * Phone push (docs/notifications.md > Phone push): every line made for a person's bell also rings their phones, through Firebase Cloud
 * Messaging. It is added at the one place the bell is written (NotificationService.send), so every `Notify.*` reaches phones with no
 * change of its own; a chat message, which is not in the bell, rings through here too. A server with no Firebase key sends nothing and nothing else changes; a failure here is logged and never fails the action.
 */
export class PushService {
  /** Test seam: a fake transport (or null for "not set up"); `undefined` goes back to Firebase. */
  static useTransport(t: PushTransport | null | undefined): void {
    override = t;
  }

  /** True when a key is set (or a test transport is in place). */
  static async isOn(): Promise<boolean> {
    return (await transport()) !== null;
  }

  /**
   * Remembers this phone for this login. A token belongs to one person: one that another login had is taken from them, so signing out
   * and in as someone else on a shared phone never rings the first person's notifications.
   */
  static async register(tenantId: string, userId: string, token: string, app: DeviceApp): Promise<void> {
    const school = new Types.ObjectId(tenantId);
    const me = new Types.ObjectId(userId);
    // The same phone under another login or another school: it goes (a token spans schools on purpose, so this is not scoped to one).
    await DeviceToken.deleteMany({ token, $or: [{ userId: { $ne: me } }, { tenantId: { $ne: school } }] }).setOptions(ALL_TENANTS);
    // Each call moves `updatedAt` on (timestamps), which is what the 90 days count from: opening the app registers again and keeps the phone.
    await DeviceToken.updateOne({ tenantId: school, userId: me, token }, { $set: { app } }, { upsert: true });
  }

  /** This phone no longer rings for this login (they signed out). Unknown tokens are not an error. */
  static async unregister(tenantId: string, userId: string, token: string): Promise<void> {
    await DeviceToken.deleteOne({ tenantId: new Types.ObjectId(tenantId), userId: new Types.ObjectId(userId), token });
  }

  /** Rings the phones of the people the lines were made for. Never throws. */
  static async deliver(lines: PushSource[]): Promise<void> {
    try {
      if (lines.length === 0) return;
      const send = await transport();
      if (!send) return;
      // The people's own logins may sit in another record of the school (a teacher of a medium), so the phones are found by person.
      const rows = await DeviceToken.find({ userId: { $in: lines.map((l) => l.userId) } })
        .setOptions(ALL_TENANTS)
        .select("userId token")
        .lean();
      if (rows.length === 0) return;
      const phonesOf = new Map<string, string[]>();
      for (const r of rows) phonesOf.set(r.userId.toString(), [...(phonesOf.get(r.userId.toString()) ?? []), r.token]);

      const messages: PushMessage[] = [];
      const schoolOf: (Types.ObjectId | undefined)[] = [];
      for (const line of lines) {
        for (const token of phonesOf.get(line.userId.toString()) ?? []) {
          schoolOf.push(line.tenantId);
          messages.push({
            token,
            title: wellFormed(line.title),
            body: line.body && wellFormed(line.body),
            data: { id: line._id.toString(), kind: line.kind, link: line.link ?? "", childId: line.childId ? line.childId.toString() : "", ...line.extra },
            ...(line.tag ? { tag: line.tag } : {}),
          });
        }
      }
      if (messages.length === 0) return;
      const outcomes = await send.send(messages);
      const dead = messages.filter((_, i) => {
        const o = outcomes[i];
        return o && !o.ok && o.dead;
      });
      if (dead.length > 0) await DeviceToken.deleteMany({ token: { $in: dead.map((m) => m.token) } }).setOptions(ALL_TENANTS);
      // Told for each school whose phones were not reached.
      const failedBySchool = new Map<string, number>();
      outcomes.forEach((o, i) => {
        if (o && !o.ok && !o.dead) failedBySchool.set(schoolOf[i]?.toString() ?? "", (failedBySchool.get(schoolOf[i]?.toString() ?? "") ?? 0) + 1);
      });
      for (const [school, failed] of failedBySchool) {
        reportError(new Error(`${failed} push ${failed === 1 ? "message was" : "messages were"} not sent`), { source: "push", ...(school ? { tenantId: school } : {}) });
      }
    } catch (err) {
      reportError(err, { source: "push" });
    }
  }
}
