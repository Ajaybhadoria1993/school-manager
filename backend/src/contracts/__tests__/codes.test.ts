import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

/**
 * Every ALL_CAPS word the server's code holds, and how many times (__snapshots__/codes.txt): above all the error codes ("CLASS_NOT_FOUND")
 * that the web and phone apps decide by. A code renamed, lost or swapped for another shows up here. One built from parts
 * (`PAPER_ON_${kind}`) is written with a * for each part.
 * Moving codes into an `ErrorCode` list keeps the counts (`ErrorCode.CLASS_NOT_FOUND` counts as one use). A new code, or a new or removed
 * use of one, is a change that is meant: `npm run test:contracts -- -u`, and read the difference before committing it.
 */

const srcDir = resolve(__dirname, "../..");
/** Not part of the running server. */
const SKIPPED = new Set(["__tests__", "test", "scripts"]);
const CODE = /^[A-Z][A-Z0-9_]{3,}$/;

const sourceFiles = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.isDirectory()) return SKIPPED.has(entry.name) ? [] : sourceFiles(join(dir, entry.name));
    return entry.name.endsWith(".ts") ? [join(dir, entry.name)] : [];
  });

/** The code a piece of the program stands for, if any. */
function codeOf(node: ts.Node): string | null {
  if (ts.isStringLiteralLike(node)) {
    // `CLASS_NOT_FOUND: "CLASS_NOT_FOUND"` in a list of codes is the list, not a use.
    const listed = ts.isPropertyAssignment(node.parent) && node.parent.name.getText() === node.text;
    return CODE.test(node.text) && !listed ? node.text : null;
  }
  if (ts.isTemplateExpression(node)) {
    const pattern = [node.head.text, ...node.templateSpans.map((span) => span.literal.text)].join("*");
    return /^[A-Z0-9_*]*$/.test(pattern) && /[A-Z]{3}/.test(pattern) ? pattern : null;
  }
  if (ts.isPropertyAccessExpression(node) && node.expression.getText() === "ErrorCode") return node.name.text;
  return null;
}

/** Read as TypeScript reads it, so that words in comments do not count. */
function codesIn(file: string, found: Map<string, number>): void {
  const source = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);
  const visit = (node: ts.Node): void => {
    const code = codeOf(node);
    if (code) found.set(code, (found.get(code) ?? 0) + 1);
    ts.forEachChild(node, visit);
  };
  visit(source);
}

describe("the error codes and other fixed words", () => {
  it("are all still there, as often as before", async () => {
    const found = new Map<string, number>();
    for (const file of sourceFiles(srcDir)) codesIn(file, found);
    const lines = [...found.keys()].sort().map((code) => `${code} ${found.get(code)}`);
    await expect(`${lines.join("\n")}\n`).toMatchFileSnapshot("__snapshots__/codes.txt");
  });
});
