import { shrinkPicture } from "./image";

/** A joining document (docs/profiles.md): a PDF or a picture, up to 2 MB. */
export const DOCUMENT_ACCEPT = "application/pdf,image/jpeg,image/png,image/webp";
const MAX_DOCUMENT_BYTES = 2 * 1024 * 1024;

/** What is sent for the chosen file; null when it is too big. A phone's photo of a paper is drawn again smaller, still easy to read. */
export async function documentForm(chosen: File): Promise<FormData | null> {
  const file = chosen.size > MAX_DOCUMENT_BYTES && chosen.type.startsWith("image/") ? await shrinkPicture(chosen, 2000, "image/jpeg", 0.85) : chosen;
  if (file.size > MAX_DOCUMENT_BYTES) return null;
  const body = new FormData();
  body.append("document", file, chosen.name);
  return body;
}
