import { reportError } from "../../../utils/logger";
import { isRefusedValue, isUnusableTemplate, sendWhatsAppPicture } from "../../../utils/whatsapp";
import { SchoolBanner, type BannerKind } from "./schoolBanner";

/** One way to say it. `send` gives false when it cannot be sent this way (no banner), and the next way is tried. */
export interface Way {
  template: string;
  send: () => Promise<void | false>;
}

/** Templates Meta could not use a short while ago (not approved yet, paused): not tried again for each message meanwhile. */
const refused = new Map<string, number>();
const REFUSED_FOR_MS = 60 * 60_000;
export const forgetRefusals = () => refused.clear();

/** The newest template first, an older one only when Meta cannot use it, so the message still arrives and never goes twice. */
export async function sendNewest(tenantId: string, ways: Way[]): Promise<void> {
  for (const [i, { template, send }] of ways.entries()) {
    const last = i === ways.length - 1;
    if (!last && Date.now() - (refused.get(template) ?? -Infinity) < REFUSED_FOR_MS) continue;
    try {
      if ((await send()) !== false) return;
    } catch (err) {
      // Anything else (a wrong number, too many messages, a time-out) would fail the older one too, or send the message twice.
      if (last || !isUnusableTemplate(err)) throw err;
      refused.set(template, Date.now());
      reportError(err, { source: "whatsapp", tenantId, template });
    }
  }
}

/** A template with the school's own banner at its head. */
export function withBanner(tenantId: string, kind: BannerKind, template: string, mobile: string, values: string[]): Way {
  return {
    template,
    send: async () => {
      const picture = await SchoolBanner.idOf(tenantId, kind);
      if (!picture) return false;
      try {
        await sendWhatsAppPicture(mobile, template, picture, values);
      } catch (err) {
        // Meta said no to a value, so nothing went. It may be the picture (no longer there): made anew next time, and this message goes without.
        if (!isRefusedValue(err)) throw err;
        SchoolBanner.forget(picture);
        reportError(err, { source: "whatsapp", tenantId, template });
        return false;
      }
    },
  };
}
