/** The most the server takes for a student's photo (it is shrunk before it is sent, so a phone's 4 MB picture goes as about 40 KB). */
export const MAX_PHOTO_BYTES = 300 * 1024;
const LONGEST_SIDE = 480;

/** The most the server takes for a school's logo. A bigger picture is made smaller first (`shrinkLogo`), so any picture can be chosen. */
export const MAX_LOGO_BYTES = 500 * 1024;
/** A logo is printed small (report cards, receipts, the top bar): 512 pixels on its longest side is plenty. */
const LOGO_LONGEST_SIDE = 512;
/** A PNG or JPEG with a longer side than this is drawn again: a PDF receipt has to open it while everyone else waits. */
export const MAX_LOGO_SIDE = 1024;

/** The form a photo is sent in (the server reads the "photo" field). */
export function photoForm(picture: Blob, fileName: string): FormData {
  const body = new FormData();
  body.append("photo", picture, fileName);
  return body;
}

/** A picture drawn again with no side longer than `longestSide`, as `type`; null when the browser cannot do it (an old one, a file it cannot read). */
async function redraw(file: File, longestSide: number, type: string, quality: number): Promise<Blob | null> {
  try {
    if (typeof createImageBitmap !== "function" || typeof document === "undefined") return null;
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, longestSide / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) return null;
    // A JPEG has no see-through: without a white sheet under it, a see-through picture would turn black.
    if (type === "image/jpeg") {
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, canvas.width, canvas.height);
    }
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
  } catch {
    return null;
  }
}

/** The redrawn picture when it is smaller; otherwise, and when the browser cannot redraw it, the picture as it is. */
export async function shrinkPicture(file: File, longestSide: number, type: string, quality: number): Promise<Blob> {
  const blob = await redraw(file, longestSide, type, quality);
  return blob && blob.size < file.size ? blob : file;
}

/** The longer of a picture's two sides; 0 when the browser cannot say. */
async function longestSideOf(file: File): Promise<number> {
  try {
    const bitmap = await createImageBitmap(file);
    return Math.max(bitmap.width, bitmap.height);
  } catch {
    return 0;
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
 * A school's logo, ready to send. A PNG or JPEG within both limits goes as it is (its own quality). A bigger one, and any WebP, is drawn again,
 * never as a WebP, which a PDF receipt cannot print: a JPEG stays a JPEG; the rest become PNGs, which keep a see-through background (a JPEG
 * would turn it black), smaller until one fits (at 256 pixels any picture does). A picture the browser cannot draw goes as it is if it is small
 * enough, for the server to say what is wrong with it; null: it is too big and could not be made smaller.
 */
export async function shrinkLogo(file: File): Promise<Blob | null> {
  const small = file.size <= MAX_LOGO_BYTES;
  if (small && file.type !== "image/webp" && (await longestSideOf(file)) <= MAX_LOGO_SIDE) return file;
  const type = file.type === "image/jpeg" ? "image/jpeg" : "image/png";
  for (const side of [LOGO_LONGEST_SIDE, 384, 256]) {
    const redrawn = await redraw(file, side, type, 0.9);
    if (redrawn && redrawn.size <= MAX_LOGO_BYTES) return redrawn;
  }
  return small ? file : null;
}
