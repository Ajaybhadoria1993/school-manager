import { writeFileSync } from "fs";
import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** Ghostscript is not on a developer's computer: it is stood in for, and writes what each test says. */
const gs = vi.hoisted(() => ({ calls: 0, output: null as Buffer | null }));
vi.mock("child_process", () => ({
  execFile: (_command: string, args: string[], _options: object, done: (err: Error | null) => void) => {
    gs.calls += 1;
    if (!gs.output) return done(new Error("gs is not there"));
    writeFileSync(args.find((a) => a.startsWith("-sOutputFile="))!.slice("-sOutputFile=".length), gs.output);
    done(null);
  },
}));

import { errorHandler } from "../../middleware/errorHandler";
import { documentFile } from "../../middleware/uploadDocument";
import { compressPdf } from "../compressPdf";

const MB = 1024 * 1024;
const pdf = (bytes: number, inside = "") => Buffer.concat([Buffer.from(`%PDF-1.4\n${inside}`), Buffer.alloc(bytes, 32)]);

beforeEach(() => {
  gs.calls = 0;
  gs.output = null;
});

describe("compressPdf", () => {
  it("gives the smaller PDF", async () => {
    gs.output = pdf(100);
    expect(await compressPdf(pdf(MB))).toEqual(gs.output);
  });

  it("leaves a small PDF and a signed one as they are", async () => {
    gs.output = pdf(100);
    const small = pdf(1000);
    const signed = pdf(MB, "/ByteRange [0 1 2 3]");
    expect(await compressPdf(small)).toBe(small);
    expect(await compressPdf(signed)).toBe(signed);
    expect(gs.calls).toBe(0);
  });

  it("keeps the PDF when Ghostscript fails or makes it bigger", async () => {
    const big = pdf(MB);
    expect(await compressPdf(big)).toBe(big);
    gs.output = pdf(2 * MB);
    expect(await compressPdf(big)).toBe(big);
  });
});

describe("an uploaded PDF", () => {
  const app = express();
  app.put("/", documentFile, (req, res) => void res.json({ size: req.file!.size }));
  app.use(errorHandler);
  const send = (file: Buffer) => request(app).put("/").attach("document", file, "scan.pdf");

  it("over 2 MB is taken when it compresses to within the limit", async () => {
    gs.output = pdf(100);
    const res = await send(pdf(5 * MB));
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.size).toBe(gs.output.length);
  });

  it("is refused when it stays over 2 MB, or is over 10 MB", async () => {
    const stays = await send(pdf(3 * MB));
    expect(stays.body).toMatchObject({ code: "DOCUMENT_TOO_BIG", message: expect.stringContaining("2 MB") });
    const huge = await send(pdf(10 * MB));
    expect(huge.body).toMatchObject({ code: "DOCUMENT_TOO_BIG", message: expect.stringContaining("10 MB") });
  });
});
