import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useMarksDraft } from "../useMarksDraft";

const sheet = (a: number | null, b: number | null) => [
  { id: "a", marks: a, absent: false },
  { id: "b", marks: b, absent: false },
];

describe("marks being typed while the sheet is read again (live screens)", () => {
  it("keeps what was typed, and takes the new value in a box nobody touched", () => {
    const { result, rerender } = renderHook(({ students }) => useMarksDraft(students), { initialProps: { students: sheet(null, 10) } });
    act(() => result.current[1]((m) => ({ ...m, a: { marks: "17", absent: false } })));
    rerender({ students: sheet(3, 12) });
    expect(result.current[0]).toEqual({ a: { marks: "17", absent: false }, b: { marks: "12", absent: false } });
  });

  it("starts as the sheet says", () => {
    const { result } = renderHook(() => useMarksDraft(STILL));
    expect(result.current[0]).toEqual({ a: { marks: "5", absent: false }, b: { marks: "", absent: false } });
  });
});

const STILL = sheet(5, null);
