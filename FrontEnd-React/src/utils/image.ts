/** The most the server takes for a student's photo (it is shrunk before it is sent, so a phone's 4 MB picture goes as about 40 KB). */
export const MAX_PHOTO_BYTES = 300 * 1024;
const LONGEST_SIDE = 480;

/** The most the server takes for a school's logo. A bigger picture is made smaller first (`shrinkLogo`), so any picture can be chosen. */
export const MAX_LOGO_BYTES = 500 * 1024;
/** A logo is printed small (report cards, receipts, the top bar): 512 pixels on its longest side is plenty. */
const LOGO_LONGEST_SIDE = 512;

/** The form a photo is sent in (the server reads the "photo" field). */
export function photoForm(picture: Blob, fileName: string): FormData {
  const body = new FormData();
  body.append("photo", picture, fileName);
  return body;
}

/**
 * A picture drawn again with no side longer than `longestSide`, as `type`. When the browser cannot do it (an old one, a picture it cannot
 * read), or the result is not smaller, the picture is given back as it is.
 */
export async function shrinkPicture(file: File, longestSide: number, type: string, quality: number): Promise<Blob> {
  try {
    if (typeof createImageBitmap !== "function" || typeof document === "undefined") return file;
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, longestSide / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) return file;
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
    return blob && blob.size < file.size ? blob : file;
  } catch {
    return file;
  }
}

/**
 * A picture a person chose, made small for an ID card: no side longer than 480 pixels, as a JPEG. When the browser cannot do it the picture
 * goes as it is, and the server's own size check says if it is too big.
 */
export function shrinkPhoto(file: File): Promise<Blob> {
  return shrinkPicture(file, LONGEST_SIDE, "image/jpeg", 0.85);
}

/**
 * A school's logo, ready to send. One within the limit goes as it is (its own quality). A bigger one is drawn again at 512 pixels as a WebP,
 * which keeps a see-through background (a JPEG would turn it black), so a 4 MB picture goes as a few dozen KB. null: it could not be made
 * small enough (the browser could not read it).
 */
export async function shrinkLogo(file: File): Promise<Blob | null> {
  if (file.size <= MAX_LOGO_BYTES) return file;
  const smaller = await shrinkPicture(file, LOGO_LONGEST_SIDE, "image/webp", 0.9);
  return smaller.size <= MAX_LOGO_BYTES ? smaller : null;
}
