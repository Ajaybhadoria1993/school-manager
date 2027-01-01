import { describe, it, expect } from "vitest";
import path from "path";
import { pathToFileURL } from "url";
import { DEFAULT_DESIGN, DEFAULT_LETTERHEAD } from "../marksheet.constants";
import { marksheetLetterheadSchema } from "../schemas/marksheet.schemas";

/** The design a school begins with is written twice (the web app and the server): they must stay equal. */
describe("the marksheet design a school begins with", () => {
  it("is one the school could save as it is", () => {
    const parsed = marksheetLetterheadSchema.safeParse({ ...DEFAULT_LETTERHEAD, design: DEFAULT_DESIGN });
    expect(parsed.success, JSON.stringify(parsed.success ? "" : parsed.error.issues)).toBe(true);
  });

  it("is the web app's MARKSHEET_DESIGN, line for line", async () => {
    const file = path.resolve(__dirname, "../../../../../FrontEnd-React/src/constants/marksheet.ts");
    expect((await import(/* @vite-ignore */ pathToFileURL(file).href)).MARKSHEET_DESIGN).toEqual(DEFAULT_DESIGN);
  });
});
