import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useSave } from "../useSave";

/** A window with one message at the bottom must say why, not "Invalid request data" (QA 2026-12-11, the calendar window). */
const refused = (message: string, details?: unknown) => () => Promise.reject({ status: 400, data: { message, code: "VALIDATION_ERROR", details } });

describe("what a Save says when the server refuses", () => {
  it("says the reason of the box", async () => {
    const { result } = renderHook(() => useSave(() => undefined));
    await act(() => result.current.run(refused("Invalid request data", [{ path: "endDate", message: "One entry is up to 90 days. Check the last day." }])));
    expect(result.current.error?.message).toBe("One entry is up to 90 days. Check the last day.");
    expect(result.current.error?.details).toHaveLength(1);
  });

  it("keeps the server's own words, and the general line when there is nothing better", async () => {
    const { result } = renderHook(() => useSave(() => undefined));
    await act(() => result.current.run(refused("This leave is already answered.")));
    expect(result.current.error?.message).toBe("This leave is already answered.");
    await act(() => result.current.run(refused("Invalid request data")));
    expect(result.current.error?.message).toBe("Invalid request data");
  });
});
