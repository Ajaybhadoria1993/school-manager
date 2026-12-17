import zlib from "node:zlib";

/** The words of a PDF made by the server, for a test to look for: each piece of text on its own line. */
export function pdfText(pdf: Buffer): string {
  const lines: string[] = [];
  for (let at = pdf.indexOf("stream\n"); at >= 0; at = pdf.indexOf("stream\n", at + 1)) {
    const end = pdf.indexOf("\nendstream", at);
    if (end < 0) break;
    let page: string;
    try {
      page = zlib.inflateSync(pdf.subarray(at + 7, end)).toString("latin1");
    } catch {
      continue; // a picture, or the "stream" inside "endstream"
    }
    for (const [, shown] of page.matchAll(/\[([^\]]*)\] TJ/g)) {
      lines.push([...shown.matchAll(/<([0-9a-f]*)>/g)].map(([, hex]) => Buffer.from(hex, "hex").toString("latin1")).join(""));
    }
  }
  return lines.join("\n");
}
