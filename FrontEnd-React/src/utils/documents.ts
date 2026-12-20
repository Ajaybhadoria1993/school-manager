import { MAX_FILE_BYTES, MAX_PDF_BYTES } from "./fileLimits";
import { shrinkPicture } from "./image";

/** A joining document (docs/profiles.md): a PDF or a picture. */
export const DOCUMENT_ACCEPT = "application/pdf,image/jpeg,image/png,image/webp";

const limitOf = (file: File) => (file.type === "application/pdf" ? MAX_PDF_BYTES : MAX_FILE_BYTES);

export const documentTooBig = (label: string, file: File) => `${label}: the file is bigger than ${limitOf(file) / (1024 * 1024)} MB. Choose a smaller file.`;

/** What is sent for the chosen file; null when it is too big. A photo of a paper is drawn again smaller, still easy to read. */
export async function documentForm(chosen: File): Promise<FormData | null> {
  const file = chosen.type.startsWith("image/") ? await shrinkPicture(chosen, 2000, "image/jpeg", 0.85) : chosen;
  if (file.size > limitOf(chosen)) return null;
  const body = new FormData();
  body.append("document", file, chosen.name);
  return body;
}
