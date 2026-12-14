import { env } from "../config/env";

/** A function, not a constant: whether a code can be sent is asked each time. */
export const isWhatsAppConfigured = () => Boolean(env.whatsapp.accessToken && env.whatsapp.phoneNumberId);

const TIMEOUT_MS = 10_000;

/** One approved template to one Indian mobile (10 digits). Throws when Meta does not accept it; the error carries Meta's reason, never the values. */
async function post(mobile: string, name: string, components: object[]): Promise<void> {
  const { accessToken, phoneNumberId, apiVersion, languageCode } = env.whatsapp;
  const response = await fetch(`https://graph.facebook.com/${apiVersion}/${phoneNumberId}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      // The 10 digits of an Indian mobile, with the country code.
      to: `91${mobile}`,
      type: "template",
      template: { name, language: { code: languageCode }, components },
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`WhatsApp refused the message (${response.status}): ${(await response.text()).slice(0, 500)}`);
}

/** Meta refuses a value with a new line, a tab or a run of spaces in it. */
const oneLine = (value: string) => value.replace(/\s+/g, " ").trim();

/**
 * A sign-in code on WhatsApp (Meta Cloud API). A business may only start a chat with an approved template; this is an AUTHENTICATION one with
 * a "Copy code" button, which takes the code twice: as the body's value and as the button's.
 */
export function sendWhatsAppCode(mobile: string, code: string): Promise<void> {
  return post(mobile, env.whatsapp.otpTemplate, [
    { type: "body", parameters: [{ type: "text", text: code }] },
    { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: code }] },
  ]);
}

/** A template with only body values, in the order of its {{1}}, {{2}}... (the UTILITY messages: main/whatsapp). */
export function sendWhatsAppTemplate(mobile: string, name: string, values: string[]): Promise<void> {
  return post(mobile, name, [{ type: "body", parameters: values.map((value) => ({ type: "text", text: oneLine(value) })) }]);
}
