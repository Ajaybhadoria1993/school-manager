import { describe, expect, it, vi } from "vitest";
import { downloadAsPdf, pdfName } from "../downloadPdf";

const made = vi.hoisted(() => ({ images: [] as number[][], saved: [] as string[] }));
vi.mock("html-to-image", () => ({ toJpeg: async () => "data:image/jpeg;base64,x" }));
vi.mock("jspdf", () => ({
  jsPDF: class {
    addImage(_data: string, _type: string, ...box: number[]) {
      made.images.push(box.map(Math.round));
    }
    save(name: string) {
      made.saved.push(name);
    }
  },
}));

const paper = (offsetWidth: number, offsetHeight: number) => ({ offsetWidth, offsetHeight }) as HTMLElement;

describe("saving the paper as a PDF", () => {
  it("puts an A4 paper on the whole page, and a longer one smaller in the middle so that it stays on one page", async () => {
    await downloadAsPdf(paper(794, 1123), "a.pdf");
    await downloadAsPdf(paper(794, 2246), "b.pdf");
    expect(made.images).toEqual([
      [0, 0, 210, 297],
      [53, 0, 105, 297],
    ]);
    expect(made.saved).toEqual(["a.pdf", "b.pdf"]);
  });

  it("names the file without the signs a computer does not take", () => {
    expect(pdfName('Class 1/2: "A" marksheet')).toBe("Class 1 2 A marksheet.pdf");
  });
});
