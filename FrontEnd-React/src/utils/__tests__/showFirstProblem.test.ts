import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { shake, showFirstProblem } from "../showFirstProblem";

const message = () => {
  const p = document.createElement("p");
  p.setAttribute("role", "alert");
  document.body.append(p);
  return p;
};

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

describe("a message that shakes", () => {
  it("shakes, then stops by itself on a timer (not on an animation event that may never come)", () => {
    const p = message();
    shake(p);
    expect(p).toHaveClass("shake");
    vi.advanceTimersByTime(499);
    expect(p).toHaveClass("shake");
    vi.advanceTimersByTime(2);
    expect(p).not.toHaveClass("shake");
  });

  it("shakes again when pressed again, and the older timer does not cut the new shake short", () => {
    const p = message();
    shake(p);
    vi.advanceTimersByTime(300);
    shake(p);
    vi.advanceTimersByTime(300);
    expect(p).toHaveClass("shake");
    vi.advanceTimersByTime(250);
    expect(p).not.toHaveClass("shake");
  });

  it("does not move for a person who asked for less motion, and leaves nothing behind", () => {
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("reduce"), media: query }));
    const p = message();
    shake(p);
    expect(p).not.toHaveClass("shake");
  });

  it("shakes every message of a form when the first problem is shown", () => {
    const form = document.createElement("form");
    document.body.append(form);
    const a = document.createElement("p");
    a.setAttribute("role", "alert");
    const b = document.createElement("p");
    b.setAttribute("role", "alert");
    form.append(a, b);
    vi.stubGlobal("requestAnimationFrame", (run: () => void) => run());
    showFirstProblem();
    expect(a).toHaveClass("shake");
    expect(b).toHaveClass("shake");
  });
});
