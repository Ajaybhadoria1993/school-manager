/** A file name from words a person typed: without the signs a computer does not take. */
export const pdfName = (words: string) => `${words.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim()}.pdf`;

/**
 * The paper on the screen as a one-page A4 PDF: a picture of it, as the browser draws it, at its own size (a paper longer than a page is drawn
 * smaller to stay on it). The two libraries are loaded only when someone downloads.
 */
export async function pdfOf(paper: HTMLElement) {
  const [{ toJpeg }, { jsPDF }] = await Promise.all([import("html-to-image"), import("jspdf")]);
  const { offsetWidth: width, offsetHeight: height } = paper;
  const picture = await toJpeg(paper, { pixelRatio: 2, quality: 0.95 });
  const pdf = new jsPDF({ unit: "mm", format: "a4" });
  const scale = Math.min(210 / width, 297 / height);
  pdf.addImage(picture, "JPEG", (210 - width * scale) / 2, 0, width * scale, height * scale);
  return pdf;
}

export async function downloadAsPdf(paper: HTMLElement, fileName: string) {
  (await pdfOf(paper)).save(fileName);
}

/** Pages of a list (ListPrinter), each already as big as the paper, as one PDF. `wide`: the paper lies on its side. */
export async function downloadPagesAsPdf(pages: HTMLElement[], fileName: string, wide = false) {
  const [{ toJpeg }, { jsPDF }] = await Promise.all([import("html-to-image"), import("jspdf")]);
  const pdf = new jsPDF({ unit: "mm", format: "a4", orientation: wide ? "landscape" : "portrait" });
  const [width, height] = wide ? [297, 210] : [210, 297];
  for (const [i, page] of pages.entries()) {
    if (i > 0) pdf.addPage();
    // The paper uses the computer's own letters, so no web font has to be put in every page's picture.
    pdf.addImage(await toJpeg(page, { pixelRatio: 2, quality: 0.9, skipFonts: true, backgroundColor: "#ffffff" }), "JPEG", 0, 0, width, height);
  }
  pdf.save(fileName);
}
