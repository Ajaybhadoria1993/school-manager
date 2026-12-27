import path from "node:path";
import { Types } from "mongoose";
import PDFDocument from "pdfkit";
import { env } from "../../../config/env";
import { reportError } from "../../../utils/logger";
import { drawableLogo } from "../../../utils/pdf/logo";
import { HINDI, registerHindi } from "../../../utils/pdf/pdfKit";
import { pdfToJpeg } from "../../../utils/pdfToJpeg";
import { uploadWhatsAppPicture } from "../../../utils/whatsapp";
import { Tenant } from "../../tenants/models/Tenant";
import { logoForPdf } from "../../tenants/services/schoolLogo";

export type BannerKind = "fee-reminder" | "fee-received" | "attendance" | "admission-inquiry" | "school-visit" | "admission-confirmed";

const BOARDS = path.resolve(__dirname, "../../../../assets/whatsapp");
/** The board's size, and where its empty plate (the logo) and the room for the name are (assets/whatsapp). */
const BOARD = { width: 1200, height: 628 };
const PLATE = { x: 70, y: 60, side: 144, pad: 10 };
const NAME = { x: 244, middle: 132, width: 886, height: 156 };
const BIGGEST = 54;
const SMALLEST = 24;

/** Only letters the two fonts have (English and its accents, Hindi). A name in another script would come out as wrong signs: no banner then. */
const DRAWABLE = /^[\u0020-\u007E\u00A0-\u00FF\u0900-\u097F\u200C\u200D\u2013\u2014\u2018\u2019\u201C\u201D]+$/;

/** "Green Valley School" -> "GV". By whole letters, so a Hindi one keeps its vowel sign. */
export function initials(name: string): string {
  const letters = new Intl.Segmenter("hi", { granularity: "grapheme" });
  return name
    .split(/\s+/)
    .flatMap((word) => [...letters.segment(word)].map((l) => l.segment).find((l) => /[\p{L}\p{N}]/u.test(l)) ?? [])
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

/** The board with the school's name and logo on it, as a one-page PDF. Null when the name cannot be written on it. */
export function bannerPdf(kind: BannerKind, name: string, logo: Buffer | undefined): Promise<Buffer> | null {
  const words = name.replace(/\s+/g, " ").trim();
  if (!words || !DRAWABLE.test(words)) return null;
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: [BOARD.width, BOARD.height], margin: 0 });
    registerHindi(doc);
    const parts: Buffer[] = [];
    doc.on("data", (part: Buffer) => parts.push(part));
    doc.on("end", () => resolve(Buffer.concat(parts)));
    doc.on("error", reject);
    try {
      doc.image(path.join(BOARDS, `${kind}.png`), 0, 0, { width: BOARD.width, height: BOARD.height });
      const face = (text: string) => doc.font(HINDI.test(text) ? "Hindi-Bold" : "Helvetica-Bold");

      const middle = PLATE.y + PLATE.side / 2;
      const inside = PLATE.side - PLATE.pad * 2;
      if (logo && drawableLogo(logo)) {
        doc.image(logo, PLATE.x + PLATE.pad, PLATE.y + PLATE.pad, { fit: [inside, inside], align: "center", valign: "center" });
      } else {
        const letters = initials(words);
        face(letters).fontSize(62);
        doc.fontSize(Math.min(62, (62 * inside) / Math.max(1, doc.widthOfString(letters))));
        doc.fillColor("#1c3f31").text(letters, PLATE.x + (PLATE.side - doc.widthOfString(letters)) / 2, middle - doc.currentLineHeight() / 2, { lineBreak: false });
      }

      // As big as it fits: one line if it can, else over more lines, never outside its room.
      face(words);
      let size = BIGGEST;
      const tooBig = () => {
        doc.fontSize(size);
        const widest = Math.max(...words.split(" ").map((word) => doc.widthOfString(word)));
        return widest > NAME.width || doc.heightOfString(words, { width: NAME.width }) > NAME.height;
      };
      doc.fontSize(size);
      if (doc.widthOfString(words) > NAME.width) size = 46;
      while (size > SMALLEST && tooBig()) size -= 2;
      doc.fontSize(size).fillColor("#ffffff");
      const height = Math.min(NAME.height, doc.heightOfString(words, { width: NAME.width }));
      doc.text(words, NAME.x, NAME.middle - height / 2, { width: NAME.width, height: NAME.height, ellipsis: true });
      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}

/** Meta keeps a picture for 30 days: one that was put up is used again until well before that. */
const KEEP_MS = 20 * 24 * 60 * 60_000;
/** After a failure (no Ghostscript, Meta away) messages go without a banner for a while, not each one held up by another try. */
const REST_MS = 10 * 60_000;
const MOST = 2_000;

/**
 * The picture at the head of a school's WhatsApp messages: its own name and logo on a blackboard. Drawn and put up once for each school and
 * kind, then named by its id; a new name or logo makes a new one. Never fails: null means the message goes without a picture.
 */
export class SchoolBanner {
  private static kept = new Map<string, { id: Promise<string | null>; until: number }>();

  static async idOf(tenantId: string, kind: BannerKind): Promise<string | null> {
    try {
      const own = await Tenant.findById(tenantId).select("parentTenantId").lean();
      const school = own && (await Tenant.findById(own.parentTenantId ?? own._id).select("name profile.logoUpdatedAt").lean());
      if (!school) return null;
      const key = [env.whatsapp.phoneNumberId, school._id, kind, school.name, school.profile?.logoUpdatedAt?.getTime() ?? 0].join("|");
      const known = SchoolBanner.kept.get(key);
      if (known && known.until > Date.now()) return await known.id;
      // Kept while it is still being made, so that a hundred reminders sent together make it once.
      const id = SchoolBanner.make(school._id, school.name, kind).catch((err) => {
        reportError(err, { source: "whatsappBanner", tenantId, kind });
        return null;
      });
      const entry = { id, until: Date.now() + KEEP_MS };
      if (SchoolBanner.kept.size >= MOST) SchoolBanner.kept.delete(SchoolBanner.kept.keys().next().value!);
      SchoolBanner.kept.set(key, entry);
      const made = await id;
      if (!made) entry.until = Date.now() + REST_MS;
      return made;
    } catch (err) {
      reportError(err, { source: "whatsappBanner", tenantId, kind });
      return null;
    }
  }

  private static async make(school: Types.ObjectId, name: string, kind: BannerKind): Promise<string | null> {
    const pdf = await bannerPdf(kind, name, await logoForPdf(school));
    // 72 dots an inch: one dot for each point of the page, so the board's own size.
    return pdf && uploadWhatsAppPicture(await pdfToJpeg(pdf, 72));
  }

  /** Forgets what is kept: a picture Meta no longer has, and every one between tests. */
  static forget(id?: string): void {
    if (id === undefined) return SchoolBanner.kept.clear();
    for (const [key, entry] of SchoolBanner.kept) void entry.id.then((kept) => kept === id && SchoolBanner.kept.delete(key));
  }
}
