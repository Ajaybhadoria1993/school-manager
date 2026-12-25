import { describe, expect, it } from "vitest";
import { bodyShapeProblem, MAX_BODY_DEPTH, MAX_BODY_ITEMS } from "../bodyShape";

/**
 * The shape guard counts what a request body holds (every item of every list and every key of every object, at any depth) and how deep it
 * goes, before anything else reads it. The promise: whatever schema a route has, the work done for one request has a ceiling.
 */

const list = (n: number, item: unknown = 1) => Array.from({ length: n }, () => item);
const nested = (depth: number): unknown => {
  let value: unknown = 1;
  for (let i = 0; i < depth; i++) value = [value]; // `depth` lists inside each other
  return value;
};

describe("what passes", () => {
  it("passes small bodies and bodies that are not containers", () => {
    expect(bodyShapeProblem({ name: "Asha", classIds: ["a", "b"], extra: { x: 1 } })).toBeNull();
    expect(bodyShapeProblem(undefined)).toBeNull();
    expect(bodyShapeProblem(null)).toBeNull();
    expect(bodyShapeProblem("text")).toBeNull();
    expect(bodyShapeProblem(5)).toBeNull();
    expect(bodyShapeProblem({})).toBeNull();
    expect(bodyShapeProblem([])).toBeNull();
  });

  it("passes the biggest bodies the app really sends, with room to spare (at least 3 times)", () => {
    // Fee upload: 2000 rows of 7 keys (fees.schemas.ts uploadSchema, MAX_UPLOAD_ROWS).
    const feeRow = { row: 1, admissionNumber: "A", amount: "1", paidOn: "d", mode: "cash", reference: "r", note: "n" };
    expect(bodyShapeProblem({ rows: list(2000, feeRow) })).toBeNull();
    // One promotion list: 1000 changes of 5 keys (MAX_PROMOTION_CHANGES), and even the 5000 a whole list may hold.
    const entry = { studentId: "s", outcome: "promote", classId: "c", sectionId: null, percent: 50 };
    expect(bodyShapeProblem({ entries: list(1000, entry) })).toBeNull();
    expect(bodyShapeProblem({ entries: list(5000, entry) })).toBeNull();
    expect(MAX_BODY_ITEMS).toBeGreaterThanOrEqual(3 * 16_001);
  });
});

describe("how many things one body may hold", () => {
  it("stops a list with more items than the ceiling, and lets one with exactly the ceiling pass", () => {
    expect(bodyShapeProblem(list(MAX_BODY_ITEMS))).toBeNull();
    expect(bodyShapeProblem(list(MAX_BODY_ITEMS + 1))).toBe("items");
  });

  it("counts the keys of an object the same way", () => {
    const keys = (n: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`k${i}`, 1]));
    expect(bodyShapeProblem(keys(MAX_BODY_ITEMS))).toBeNull();
    expect(bodyShapeProblem(keys(MAX_BODY_ITEMS + 1))).toBe("items");
  });

  it("counts the whole body, not each list: many small lists add up (the way round a per-list limit)", () => {
    const perList = 10_000;
    expect(bodyShapeProblem({ a: list(perList), b: list(perList) })).toBeNull();
    const many = Object.fromEntries(Array.from({ length: 45 }, (_, i) => [`l${i}`, list(perList)]));
    expect(bodyShapeProblem(many)).toBe("items");
    expect(bodyShapeProblem(list(45, list(perList)))).toBe("items");
  });

  it("counts items and keys together", () => {
    const rows = list(MAX_BODY_ITEMS / 2, { a: 1 }); // MAX/2 items + MAX/2 keys = the ceiling
    expect(bodyShapeProblem(rows)).toBeNull();
    expect(bodyShapeProblem([...rows, 1])).toBe("items");
  });
});

describe("how deep one body may go", () => {
  it("lets the deepest allowed body pass and stops one level more", () => {
    expect(bodyShapeProblem(nested(MAX_BODY_DEPTH))).toBeNull();
    expect(bodyShapeProblem(nested(MAX_BODY_DEPTH + 1))).toBe("depth");
  });

  it("reaches the same answer for objects inside objects", () => {
    let value: unknown = 1;
    for (let i = 0; i < MAX_BODY_DEPTH + 1; i++) value = { k: value };
    expect(bodyShapeProblem(value)).toBe("depth");
  });

  it("does not run out of stack on a body nested a hundred thousand levels (it never recurses)", () => {
    const deep = JSON.parse("[".repeat(100_000) + "]".repeat(100_000));
    expect(bodyShapeProblem(deep)).toBe("depth");
  });
});

describe("it looks no further than it needs", () => {
  it("answers fast for a huge list (it counts the length, it does not walk the items)", () => {
    const started = Date.now();
    expect(bodyShapeProblem(list(450_000, "x"))).toBe("items");
    expect(Date.now() - started).toBeLessThan(200);
  });
});
