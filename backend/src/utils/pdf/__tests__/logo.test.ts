import zlib from "node:zlib";
import { describe, expect, it } from "vitest";
import { pdfText } from "../../../test/pdfText";
import { drawableLogo, MAX_LOGO_SIDE, tooBigToDraw } from "../logo";
import { letterhead, pdfBuffer } from "../pdfKit";

const HEAD = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
function chunk(type: string, data: Buffer) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(zlib.crc32(body) >>> 0);
  return Buffer.concat([length, body, crc]);
}
function header(width: number, height: number, colour: number, depth = 8) {
  const data = Buffer.alloc(13);
  data.writeUInt32BE(width, 0);
  data.writeUInt32BE(height, 4);
  data[8] = depth;
  data[9] = colour;
  return chunk("IHDR", data);
}
const END = chunk("IEND", Buffer.alloc(0));
/** A PNG of the stated size and colour type (2: RGB, 3: palette, 6: with transparency), with whatever pixels are given. */
const png = (width: number, height: number, colour: number, pixels: Buffer, ...extra: Buffer[]) => Buffer.concat([HEAD, header(width, height, colour), ...extra, chunk("IDAT", pixels), END]);
const rows = (width: number, height: number, bytes: number, filter = 0) => {
  const raw = Buffer.alloc(height * (1 + width * bytes));
  for (let y = 0; y < height; y++) raw[y * (1 + width * bytes)] = filter;
  return zlib.deflateSync(raw);
};
const RUBBISH = Buffer.from([1, 2, 3, 4, 5, 6]);
const PALETTE = [chunk("PLTE", Buffer.alloc(3)), chunk("tRNS", Buffer.alloc(1))];
/** A JPEG as far as the library looks: its start, its size and its end. */
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x0a, 0x00, 0x0a, 0x01, 0x01, 0x11, 0x00, 0xff, 0xd9]);

const BAD: [string, Buffer][] = [
  // These three left the paper half made for ever.
  ["damaged pixels", png(10, 10, 6, RUBBISH)],
  ["a filter no PNG has", png(10, 10, 6, rows(10, 10, 4, 9))],
  ["a damaged palette picture", png(10, 10, 3, RUBBISH, ...PALETTE)],
  ["too many pixels on a side", png(MAX_LOGO_SIDE + 1, 4, 6, rows(MAX_LOGO_SIDE + 1, 4, 4))],
  ["pixels that unpack far past the stated size", png(10, 10, 6, zlib.deflateSync(Buffer.alloc(5_000_000)))],
  // The library goes by the last header: a few dozen bytes made it set aside hundreds of megabytes.
  ["a second header saying it is huge", png(1, 1, 6, rows(1, 1, 4), header(5000, 5000, 6))],
  ["a second header of an allowed size", png(1, 1, 6, rows(1, 1, 4), header(2000, 2000, 6))],
  ["a header that is not first", Buffer.concat([HEAD, chunk("tEXt", Buffer.from("a")), header(10, 10, 6), chunk("IDAT", rows(10, 10, 4)), END])],
  ["a bit depth no PNG has", Buffer.concat([HEAD, header(1024, 1024, 6, 255), chunk("IDAT", rows(1, 1, 4)), END])],
  ["a PNG cut off before its end", png(10, 10, 6, rows(10, 10, 4)).subarray(0, -12)],
  ["only the start of a PNG", Buffer.concat([HEAD, Buffer.alloc(32, 1)])],
  ["only the start of a JPEG", Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(32, 1)])],
  ["not a picture", Buffer.from("MZ this is a program")],
];

const paper = (logo: Buffer) => pdfBuffer("Test", (doc) => letterhead(doc, { name: "Sunrise Public School", address: "Bhopal", logo }, "Fee receipt"));

describe("a school's logo on a paper", () => {
  it("draws a good PNG and a good JPEG", () => {
    expect(drawableLogo(png(10, 10, 6, rows(10, 10, 4)))).toBe(true);
    expect(drawableLogo(png(10, 10, 2, rows(10, 10, 3)))).toBe(true);
    expect(drawableLogo(png(MAX_LOGO_SIDE, 4, 6, rows(MAX_LOGO_SIDE, 4, 4)))).toBe(true);
    expect(drawableLogo(JPEG)).toBe(true);
  });

  it.each(BAD)("leaves out %s, and the paper is still finished", async (_what, logo) => {
    expect(drawableLogo(logo)).toBe(false);
    const pdf = await paper(logo);
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(pdfText(pdf)).toContain("Sunrise Public School");
  }, 5_000);

  it("says which pictures are too big to take at all", () => {
    expect(tooBigToDraw(png(10_000, 10_000, 6, RUBBISH))).toBe(true);
    expect(tooBigToDraw(png(10, MAX_LOGO_SIDE + 1, 6, RUBBISH))).toBe(true);
    expect(tooBigToDraw(png(MAX_LOGO_SIDE, MAX_LOGO_SIDE, 6, RUBBISH))).toBe(false);
    expect(tooBigToDraw(png(1, 1, 6, RUBBISH, header(20_000, 20_000, 6)))).toBe(true);
    expect(tooBigToDraw(JPEG)).toBe(false);
  });
});
