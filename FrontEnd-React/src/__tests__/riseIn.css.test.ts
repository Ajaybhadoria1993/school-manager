import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * `.rise-in` wraps every page (Layouts/MainLayout.tsx). An animation that ends on `transform: translateY(0)` and keeps its end state
 * (`both`) leaves the page with a transform for good, and a transformed element becomes the containing block of every `position: fixed`
 * child: each modal on a page was then drawn inside the page's own box (its backdrop missed the sidebar and the top bar, and on a page with
 * little on it the modal sat in a 200px box that scrolled). The end state must be no transform at all.
 */
describe("the rise-in animation", () => {
  const css = readFileSync(resolve(__dirname, "../index.css"), "utf8");
  const keyframes = /@keyframes rise-in\s*\{([\s\S]*?)\n\}/.exec(css)?.[1] ?? "";
  const end = /to\s*\{([^}]*)\}/.exec(keyframes)?.[1] ?? "";

  it("is found", () => expect(keyframes).not.toBe(""));

  it("does not keep its end state once played (a kept animation still makes the page a containing block, whatever its last frame says)", () => {
    const rule = /\.rise-in\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(rule).toMatch(/animation:[^;]*rise-in/);
    expect(rule).not.toMatch(/animation:[^;]*(both|forwards)/);
  });

  it("ends with no transform, so it never becomes the containing block of a modal", () => {
    expect(end).toMatch(/transform:\s*none/);
    expect(end).not.toMatch(/translate/);
  });
});
