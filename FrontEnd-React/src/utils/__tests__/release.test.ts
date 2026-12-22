import { describe, it, expect } from "vitest";
import type { ReleaseChild } from "../../types";
import { clearOf, owingIn, sentWords, unsentOf } from "../release";

const child = (id: string, dueNow: number, sent: ReleaseChild["sent"] = null): ReleaseChild => ({ id, name: id, admissionNumber: id, rollNumber: null, fees: { dueNow, due: dueNow, hasAccount: true }, sent });
const SENT = { at: "2026-12-22T08:00:00.000Z", by: "Anita Rao", withDues: 0 };
const kids = [child("asha", 1200), child("kabir", 0), child("mira", 0, SENT), child("neel", 300, { ...SENT, withDues: 300 })];

describe("choosing whom to send", () => {
  it("offers first the children not sent whose fees are clear", () => {
    expect(clearOf(kids)).toEqual(["kabir"]);
  });
  it("counts everyone not sent yet, whatever they owe", () => {
    expect(unsentOf(kids)).toEqual(["asha", "kabir"]);
  });
  it("names the chosen children who owe, and leaves out those already sent", () => {
    expect(owingIn(kids, new Set(["asha", "kabir", "neel"])).map((c) => c.id)).toEqual(["asha"]);
    expect(owingIn(kids, new Set())).toEqual([]);
  });
  it("says when, by whom, and what was due when it was sent anyway", () => {
    const rupees = (n: number) => `₹${n}`;
    expect(sentWords(SENT, rupees)).toBe("Sent 22 Dec by Anita Rao");
    expect(sentWords({ ...SENT, withDues: 300 }, rupees)).toBe("Sent 22 Dec by Anita Rao, with ₹300 due");
  });
});
