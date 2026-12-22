import { describe, it, expect } from "vitest";
import path from "path";
import { pathToFileURL } from "url";
import { DEFAULT_TEMPLATE } from "../marksheet.constants";
import { marksheetTemplateSchema } from "../schemas/marksheet.schemas";

/** The template a school begins with is written twice (the web app shows it, the server draws a class's marksheet on it while the school has none): they must stay equal. */
describe("the marksheet template a school begins with", () => {
  it("is one the school could save as it is", () => {
    const { id: _id, ...body } = DEFAULT_TEMPLATE;
    const parsed = marksheetTemplateSchema.safeParse(body);
    expect(parsed.success, JSON.stringify(parsed.success ? "" : parsed.error.issues)).toBe(true);
  });

  it("is the web app's MARKSHEET_DEFAULT, line for line", async () => {
    const file = path.resolve(__dirname, "../../../../../FrontEnd-React/src/constants/marksheet.ts");
    const web = (await import(/* @vite-ignore */ pathToFileURL(file).href)).MARKSHEET_DEFAULT;
    const { id: _id, ...mine } = DEFAULT_TEMPLATE;
    const sameColumns = web.columns.map((c: { label: string; counts: number; exam?: string | null }) => ({ label: c.label, counts: c.counts, exam: c.exam ?? null }));
    expect({ ...web, columns: sameColumns }).toEqual(mine);
  });
});
