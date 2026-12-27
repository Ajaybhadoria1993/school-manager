import { mkdtemp, readFile, rm, writeFile } from "fs/promises";
import { tmpdir } from "os";
import path from "path";
import { ghostscript, inTurn } from "./compressPdf";

/** The first page of a PDF as a picture, at `dpi`. Throws when it cannot be made (no Ghostscript on this computer, a broken PDF). */
export function pdfToJpeg(pdf: Buffer, dpi: number): Promise<Buffer> {
  return inTurn(async () => {
    const folder = await mkdtemp(path.join(tmpdir(), "picture-"));
    try {
      const input = path.join(folder, "in.pdf");
      const output = path.join(folder, "out.jpg");
      await writeFile(input, pdf);
      await ghostscript([
        "-dSAFER",
        "-dBATCH",
        "-dNOPAUSE",
        "-dQUIET",
        "-dPDFSTOPONERROR",
        "-sDEVICE=jpeg",
        "-dJPEGQ=92",
        "-dFirstPage=1",
        "-dLastPage=1",
        // Smooth edges on the letters and lines.
        "-dTextAlphaBits=4",
        "-dGraphicsAlphaBits=4",
        `-r${dpi}`,
        `-sOutputFile=${output}`,
        input,
      ]);
      const picture = await readFile(output);
      if (picture.length === 0) throw new Error("Ghostscript made an empty picture");
      return picture;
    } finally {
      await rm(folder, { recursive: true, force: true }).catch(() => undefined);
    }
  });
}
