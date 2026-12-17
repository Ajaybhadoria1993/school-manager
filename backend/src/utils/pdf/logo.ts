import { createHash } from "node:crypto";
import zlib from "node:zlib";
import PDFDocument from "pdfkit";

/**
 * Whether a school's logo can go on a PDF. The library opens a PNG's pixels while the server waits: a huge one stalls everyone, and a damaged
 * one leaves the paper half made, never finished (the download hangs and no receipt is sent). So a PNG is read through first, and the picture
 * is tried out before it is drawn.
 */
export const MAX_LOGO_SIDE = 2048;

const PNG_HEAD = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const isPng = (file: Buffer) => file.subarray(0, 8).equals(PNG_HEAD);

/** The bit depths PNG has for each colour type. The library believes whatever is written, and sets aside memory by it. */
const DEPTHS: Record<number, number[]> = { 0: [1, 2, 4, 8, 16], 2: [8, 16], 3: [1, 2, 4, 8], 4: [8, 16], 6: [8, 16] };

/** A PNG's parts in order, up to where the file stops making sense. */
function chunks(file: Buffer): { type: string; data: Buffer }[] {
  const out: { type: string; data: Buffer }[] = [];
  for (let at = 8; at + 12 <= file.length; ) {
    const length = file.readUInt32BE(at);
    if (length > file.length - at - 12) break;
    const type = file.toString("ascii", at + 4, at + 8);
    out.push({ type, data: file.subarray(at + 8, at + 8 + length) });
    if (type === "IEND") break;
    at += 12 + length;
  }
  return out;
}

/** A PNG that says, anywhere, that it has more pixels on a side than the server draws. */
export function tooBigToDraw(file: Buffer): boolean {
  return isPng(file) && chunks(file).some((c) => c.type === "IHDR" && c.data.length >= 8 && (c.data.readUInt32BE(0) > MAX_LOGO_SIDE || c.data.readUInt32BE(4) > MAX_LOGO_SIDE));
}

/**
 * A whole PNG with one header, first, that the library can be trusted with: it takes the last header it meets, so a second one would undo every
 * check made on the first. A small file can also unpack into gigabytes: the pixels must fit in what the header allows.
 */
function soundPng(file: Buffer): boolean {
  if (tooBigToDraw(file)) return false;
  const parts = chunks(file);
  const [head] = parts;
  if (!head || head.type !== "IHDR" || head.data.length !== 13 || parts.filter((c) => c.type === "IHDR").length !== 1) return false;
  if (parts[parts.length - 1].type !== "IEND") return false;
  const width = head.data.readUInt32BE(0);
  const height = head.data.readUInt32BE(4);
  if (!width || !height || !DEPTHS[head.data[9]]?.includes(head.data[8]) || head.data[12] > 1) return false;
  try {
    // At most 8 bytes each pixel, and a byte for each row (an interlaced picture has about twice the rows).
    zlib.inflateSync(Buffer.concat(parts.filter((c) => c.type === "IDAT").map((c) => c.data)), { maxOutputLength: width * height * 8 + height * 2 + 1024 });
    return true;
  } catch {
    return false;
  }
}

function tryOut(file: Buffer): boolean {
  if (isPng(file) && !soundPng(file)) return false;
  try {
    // A paper of its own, thrown away: what goes wrong with the picture goes wrong here, not on the real one.
    new PDFDocument().image(file, 0, 0, { fit: [1, 1] });
    return true;
  } catch {
    return false;
  }
}

/** What was found for the logos seen lately, so that a school's logo is not tried out again for every receipt. */
const seen = new Map<string, boolean>();
const SEEN_MOST = 200;

/** True when the picture can safely be drawn: asked before a logo goes on a paper. */
export function drawableLogo(file: Buffer): boolean {
  const key = createHash("sha256").update(file).digest("base64");
  const known = seen.get(key);
  if (known !== undefined) return known;
  const drawable = tryOut(file);
  if (seen.size >= SEEN_MOST) seen.delete(seen.keys().next().value!);
  seen.set(key, drawable);
  return drawable;
}
