import { afterEach, describe, expect, it, vi } from "vitest";
import { MAX_LOGO_BYTES, shrinkLogo } from "../image";

/**
 * A school's logo can be any picture: a PNG or JPEG within the limits goes as it is, a bigger one (and any WebP) is drawn again, never as a
 * WebP, which a PDF receipt cannot print; one too big that the browser cannot read is refused (null).
 */

const file = (bytes: number, type = "image/png") => new File([new Uint8Array(bytes)], "logo.png", { type });

/** A browser that can read and draw pictures: the drawing answers with `out` bytes, and remembers the size and type it was asked for. */
function drawingBrowser(out: number | ((width: number) => number), picture = { width: 2048, height: 1024 }) {
  const asked: { width: number; height: number; type: string }[] = [];
  vi.stubGlobal("createImageBitmap", async () => picture);
  const real = document.createElement.bind(document);
  vi.spyOn(document, "createElement").mockImplementation((tag: string) => {
    if (tag !== "canvas") return real(tag);
    const canvas = { width: 0, height: 0, getContext: () => ({ drawImage: () => undefined, fillRect: () => undefined }), toBlob: (done: (b: Blob) => void, type: string) => {
      asked.push({ width: canvas.width, height: canvas.height, type });
      done(new Blob([new Uint8Array(typeof out === "function" ? out(canvas.width) : out)], { type }));
    } };
    return canvas as unknown as HTMLElement;
  });
  return asked;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("a school's logo before it is sent", () => {
  it("a PNG or JPEG within 500 KB and 1024 pixels goes as it is", async () => {
    const asked = drawingBrowser(10, { width: 1024, height: 600 });
    for (const small of [file(MAX_LOGO_BYTES), file(1000, "image/jpeg")]) expect(await shrinkLogo(small)).toBe(small);
    expect(asked).toEqual([]);
  });

  it("a bigger one is drawn again at 512 pixels on its longest side, as a PNG (a see-through background stays)", async () => {
    const asked = drawingBrowser(40 * 1024);
    const sent = await shrinkLogo(file(4 * 1024 * 1024));
    expect(asked).toEqual([{ width: 512, height: 256, type: "image/png" }]);
    expect(sent?.size).toBe(40 * 1024);
    expect(sent?.type).toBe("image/png");
  });

  it("a small file with too many pixels is made smaller too, or the server would refuse it", async () => {
    const asked = drawingBrowser(40 * 1024, { width: 4096, height: 1024 });
    const sent = await shrinkLogo(file(20 * 1024));
    expect(asked).toEqual([{ width: 512, height: 128, type: "image/png" }]);
    expect(sent?.type).toBe("image/png");
  });

  it("a WebP goes as a PNG whatever its size, though the PNG is the bigger file", async () => {
    drawingBrowser(90 * 1024);
    const sent = await shrinkLogo(file(10 * 1024, "image/webp"));
    expect(sent?.type).toBe("image/png");
    expect(sent?.size).toBe(90 * 1024);
  });

  it("a photograph (JPEG) stays a JPEG, so that it is small and a receipt can print it", async () => {
    const asked = drawingBrowser(60 * 1024);
    expect((await shrinkLogo(file(2 * 1024 * 1024, "image/jpeg")))?.type).toBe("image/jpeg");
    expect(asked).toEqual([{ width: 512, height: 256, type: "image/jpeg" }]);
  });

  it("a PNG still too big at 512 pixels is drawn smaller, never as a WebP", async () => {
    const asked = drawingBrowser((width) => (width > 256 ? MAX_LOGO_BYTES + 1 : 1000));
    expect((await shrinkLogo(file(2 * 1024 * 1024)))?.type).toBe("image/png");
    expect(asked.map((a) => [a.width, a.type])).toEqual([[512, "image/png"], [384, "image/png"], [256, "image/png"]]);
  });

  it("a small one the browser cannot read goes as it is, for the server to judge", async () => {
    const webp = file(1000, "image/webp");
    expect(await shrinkLogo(webp)).toBe(webp);
  });

  it("a big one the browser cannot read, or cannot make small enough, is not sent", async () => {
    expect(await shrinkLogo(file(MAX_LOGO_BYTES + 1))).toBeNull();
    drawingBrowser(MAX_LOGO_BYTES + 10);
    expect(await shrinkLogo(file(2 * 1024 * 1024))).toBeNull();
  });
});
