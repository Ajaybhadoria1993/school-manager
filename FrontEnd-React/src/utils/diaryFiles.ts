import type { DiaryPart } from "../types";
import { MAX_FILE_BYTES, MAX_PDF_BYTES } from "./fileLimits";
import { shrinkPicture } from "./image";

/** The server's limits (backend: classroom/services/diaryFiles.ts). */
export const MAX_FILES_PER_PART = 3;
export const DIARY_FILE_ACCEPT = "image/jpeg,image/png,image/webp,application/pdf";

/** Large enough to read a notebook page, small enough to send on a slow line. */
const LONGEST_SIDE = 1600;
const PICTURES = ["image/jpeg", "image/png", "image/webp"];

export const PART_WORD: Record<DiaryPart, string> = { taught: "class work", homework: "homework" };

/** How a photo of the diary shows as a small box, and what it is called there. */
export const chipClass = "inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 text-xs font-semibold text-foreground";
export const fileWord = (file: { contentType: string }) => (file.contentType === "application/pdf" ? "PDF" : "Photo");

const tooBig = (what: string, bytes: number) => new Error(`The ${what} is bigger than ${bytes / (1024 * 1024)} MB. Choose a smaller file.`);

/** A chosen file, ready to send: a picture is drawn smaller first. Throws an Error whose message is for the person. */
export async function prepareDiaryFile(file: File): Promise<File> {
  if (file.type === "application/pdf") {
    if (file.size > MAX_PDF_BYTES) throw tooBig("PDF", MAX_PDF_BYTES);
    return file;
  }
  if (!PICTURES.includes(file.type)) throw new Error("Only a JPG, PNG, WebP or PDF file can be attached.");
  const small = await shrinkPicture(file, LONGEST_SIDE, "image/jpeg", 0.82);
  if (small.size > MAX_FILE_BYTES) throw tooBig("photo", MAX_FILE_BYTES);
  return small === file ? file : new File([small], `${file.name.replace(/\.[^.]*$/, "") || "photo"}.jpg`, { type: "image/jpeg" });
}

/** A file the server sent as base64, as a File again (a phone's upload coming to the computer). */
export function fileFromBase64(base64: string, name: string, type: string): File {
  const text = atob(base64);
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i += 1) bytes[i] = text.charCodeAt(i);
  return new File([bytes], name, { type });
}

/** The diary saved with photos: its words as JSON in "data", the new files by half (backend: middleware/uploadDiary.ts). */
export function diaryForm(words: object, files: Record<DiaryPart, File[]>, removeFileIds: string[]): FormData {
  const body = new FormData();
  body.append("data", JSON.stringify({ ...words, removeFileIds }));
  for (const part of ["taught", "homework"] as const) for (const file of files[part]) body.append(`${part}Files`, file, file.name);
  return body;
}

/**
 * The address the QR code opens on the phone: this site's own, or VITE_PUBLIC_APP_URL when set. A phone cannot open "localhost", so on a
 * developer's computer the site has to be opened by its network address.
 */
export function phoneUploadUrl(link: string): { url: string; localOnly: boolean } {
  const set = import.meta.env.VITE_PUBLIC_APP_URL as string | undefined;
  const origin = (set || window.location.origin).replace(/\/+$/, "");
  return { url: `${origin}/phone-upload#${link}`, localOnly: !set && /^(localhost|127\.|\[::1\])/.test(window.location.hostname) };
}
