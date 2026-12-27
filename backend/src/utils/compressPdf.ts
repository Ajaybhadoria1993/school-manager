import { execFile } from "child_process";
import { mkdtemp, readFile, rm, writeFile } from "fs/promises";
import { tmpdir } from "os";
import path from "path";
import { logger } from "./logger";

/** The biggest upload taken in. A PDF has to come down to the module's own limit (2 MB) before it is kept. */
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

/** A PDF this small is not worth compressing. */
const SMALL_ENOUGH_BYTES = 300 * 1024;
const TIMEOUT_MS = 30_000;

/** Ghostscript runs for one PDF at a time, so uploads cannot take up the whole server. */
let queue: Promise<unknown> = Promise.resolve();
export function inTurn<T>(work: () => Promise<T>): Promise<T> {
  const mine = queue.then(work);
  queue = mine.catch(() => undefined);
  return mine;
}

/** A digitally signed PDF loses its signature when it is written again, so it is left alone. */
const isSigned = (pdf: Buffer) => pdf.includes("/ByteRange");

/** The PDF made smaller with Ghostscript; the same PDF when that is not possible (locked, broken, signed, no Ghostscript here). */
export function compressPdf(pdf: Buffer): Promise<Buffer> {
  if (pdf.length <= SMALL_ENOUGH_BYTES || isSigned(pdf)) return Promise.resolve(pdf);
  return inTurn(() => runGhostscript(pdf));
}

/** Never fails: whatever goes wrong, the PDF comes back as it was. */
async function runGhostscript(pdf: Buffer): Promise<Buffer> {
  let folder = "";
  try {
    folder = await mkdtemp(path.join(tmpdir(), "pdf-"));
    const input = path.join(folder, "in.pdf");
    const output = path.join(folder, "out.pdf");
    await writeFile(input, pdf);
    await ghostscript([
      "-dSAFER",
      "-dBATCH",
      "-dNOPAUSE",
      "-dQUIET",
      "-dPDFSTOPONERROR",
      "-sDEVICE=pdfwrite",
      // Pictures inside the PDF at 150 dpi: still easy to read and to print.
      "-dPDFSETTINGS=/ebook",
      `-sOutputFile=${output}`,
      input,
    ]);
    const smaller = await readFile(output);
    return smaller.length > 0 && smaller.length < pdf.length ? smaller : pdf;
  } catch (err) {
    logger.warn(`A PDF was kept as it is, Ghostscript could not compress it: ${(err as Error).message}`);
    return pdf;
  } finally {
    if (folder) await rm(folder, { recursive: true, force: true }).catch(() => undefined);
  }
}

export function ghostscript(args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile("gs", args, { timeout: TIMEOUT_MS }, (err) => (err ? reject(err) : resolve()));
  });
}

/** Compresses the PDFs among the uploaded files. False when a file is still bigger than `maxBytes`. */
export async function fitFiles(files: Express.Multer.File[], maxBytes: number): Promise<boolean> {
  for (const file of files) {
    if (file.buffer.toString("latin1", 0, 5) === "%PDF-") {
      file.buffer = await compressPdf(file.buffer);
      file.size = file.buffer.length;
    }
  }
  return files.every((file) => file.buffer.length <= maxBytes);
}
