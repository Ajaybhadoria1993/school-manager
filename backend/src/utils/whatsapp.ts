import { env } from "../config/env";

/** A function, not a constant: whether a code can be sent is asked each time. */
export const isWhatsAppConfigured = () => Boolean(env.whatsapp.accessToken && env.whatsapp.phoneNumberId);

const TIMEOUT_MS = 10_000;

/** Meta answered and said no: nothing was sent (unlike a time-out, after which the message may still have gone). `code` is Meta's own. */
export class WhatsAppRefused extends Error {
  constructor(
    message: string,
    readonly status?: number,
    readonly code?: number
  ) {
    super(message);
  }
}

/** The template or the PDF is what Meta refused (not approved yet, paused, other values than it takes): another template may still go. */
const UNUSABLE = new Set([131052, 131053, 132000, 132001, 132005, 132007, 132012, 132015, 132016]);
export const isUnusableTemplate = (err: unknown) => err instanceof WhatsAppRefused && err.code !== undefined && UNUSABLE.has(err.code);

/** Meta did not take one of the values (a picture it no longer has, or a wrong number): it said no, so nothing was sent. */
export const isRefusedValue = (err: unknown) => err instanceof WhatsAppRefused && (err.code === 100 || err.code === 131009);

/** Too many at once, or Meta's service down for a moment: it said no, so the same message can be tried again without going twice. */
const BUSY = new Set([4, 80007, 130429, 131016, 131056]);
const isBusy = (err: unknown) => err instanceof WhatsAppRefused && (err.status === 429 || (err.code !== undefined && BUSY.has(err.code)));

/** How long to wait before each further try (a test makes these nothing). */
export const WHATSAPP_RETRY = { waitsMs: [2_000, 10_000] };
const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

async function whileBusy(send: () => Promise<void>): Promise<void> {
  for (const wait of WHATSAPP_RETRY.waitsMs) {
    try {
      return await send();
    } catch (err) {
      if (!isBusy(err)) throw err;
      await sleep(wait);
    }
  }
  await send();
}

async function refusal(what: string, response: Response): Promise<WhatsAppRefused> {
  const said = await response.text().catch(() => "");
  let code: number | undefined;
  try {
    code = (JSON.parse(said) as { error?: { code?: number } }).error?.code;
  } catch {
    // Not Meta's usual answer (a gateway's page): there is no code to go by.
  }
  return new WhatsAppRefused(`WhatsApp refused the ${what} (${response.status}): ${said.slice(0, 500)}`, response.status, code);
}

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
  if (!response.ok) throw await refusal("message", response);
}

/** A file on Meta's side: the id a message names it by. */
export interface UploadedFile {
  id: string;
  filename: string;
}

/** Puts a PDF on Meta's side (kept there for 30 days). */
export const uploadWhatsAppFile = (file: { filename: string; pdf: Buffer }) => putUp({ filename: file.filename, bytes: file.pdf, type: "application/pdf" });

/** The same for a JPEG picture; gives the id a message names it by. */
export const uploadWhatsAppPicture = async (jpeg: Buffer) => (await putUp({ filename: "banner.jpg", bytes: jpeg, type: "image/jpeg" })).id;

interface NewFile {
  filename: string;
  bytes: Buffer;
  type: string;
}

/** Tried twice: putting a file up again sends nothing to anyone. */
async function putUp(file: NewFile): Promise<UploadedFile> {
  try {
    return await upload(file);
  } catch {
    await sleep(WHATSAPP_RETRY.waitsMs[0]);
    return upload(file);
  }
}

async function upload(file: NewFile): Promise<UploadedFile> {
  const { accessToken, phoneNumberId, apiVersion } = env.whatsapp;
  const form = new FormData();
  form.append("messaging_product", "whatsapp");
  form.append("file", new Blob([new Uint8Array(file.bytes)], { type: file.type }), file.filename);
  const response = await fetch(`https://graph.facebook.com/${apiVersion}/${phoneNumberId}/media`, {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}` },
    body: form,
    signal: AbortSignal.timeout(TIMEOUT_MS * 3),
  });
  if (!response.ok) throw await refusal("file", response);
  const { id } = (await response.json()) as { id?: string };
  if (!id) throw new WhatsAppRefused("WhatsApp gave no id for the file");
  return { id, filename: file.filename };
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
  return whileBusy(() => post(mobile, name, [bodyOf(values)]));
}

const bodyOf = (values: string[]) => ({ type: "body", parameters: values.map((value) => ({ type: "text", text: oneLine(value) })) });

/** A template with a picture at its head (header type "Image"), then its body values. */
export function sendWhatsAppPicture(mobile: string, name: string, imageId: string, values: string[]): Promise<void> {
  return whileBusy(() => post(mobile, name, [{ type: "header", parameters: [{ type: "image", image: { id: imageId } }] }, bodyOf(values)]));
}

/** A template with a PDF at its head (header type "Document"), then its body values. */
export function sendWhatsAppDocument(mobile: string, name: string, file: UploadedFile, values: string[]): Promise<void> {
  return whileBusy(() => post(mobile, name, [{ type: "header", parameters: [{ type: "document", document: { id: file.id, filename: file.filename } }] }, bodyOf(values)]));
}
