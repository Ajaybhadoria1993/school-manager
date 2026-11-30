import { afterEach, describe, expect, it, vi } from "vitest";
import { MAX_LOGO_BYTES, shrinkLogo } from "../image";

/**
 * A school's logo can be any picture: one within 500 KB goes as it is, a bigger one is drawn again at 512 pixels as a WebP before it is
 * sent, and one the browser cannot read is refused (null) instead of being sent to a server that would refuse it.
 */

const file = (bytes: number, type = "image/png") => new File([new Uint8Array(bytes)], "logo.png", { type });

/** A browser that can read and draw pictures: the drawing answers with `out` bytes, and remembers the size and type it was asked for. */
function drawingBrowser(out: number) {
  const asked: { width: number; height: number; type: string }[] = [];
  vi.stubGlobal("createImageBitmap", async () => ({ width: 2048, height: 1024 }));
  const real = document.createElement.bind(document);
  vi.spyOn(document, "createElement").mockImplementation((tag: string) => {
    if (tag !== "canvas") return real(tag);
    const canvas = { width: 0, height: 0, getContext: () => ({ drawImage: () => undefined }), toBlob: (done: (b: Blob) => void, type: string) => {
      asked.push({ width: canvas.width, height: canvas.height, type });
      done(new Blob([new Uint8Array(out)], { type }));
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
  it("a picture within 500 KB goes as it is", async () => {
    const small = file(MAX_LOGO_BYTES);
    expect(await shrinkLogo(small)).toBe(small);
  });

  it("a bigger one is drawn again at 512 pixels on its longest side, as a WebP (a see-through background stays)", async () => {
    const asked = drawingBrowser(40 * 1024);
    const sent = await shrinkLogo(file(4 * 1024 * 1024));
    expect(asked).toEqual([{ width: 512, height: 256, type: "image/webp" }]);
    expect(sent?.size).toBe(40 * 1024);
    expect(sent?.type).toBe("image/webp");
  });

  it("one the browser cannot read, or cannot make small enough, is not sent", async () => {
    expect(await shrinkLogo(file(MAX_LOGO_BYTES + 1))).toBeNull();
    drawingBrowser(MAX_LOGO_BYTES + 10);
    expect(await shrinkLogo(file(2 * 1024 * 1024))).toBeNull();
  });
});
