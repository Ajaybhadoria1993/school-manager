import { describe, expect, it } from "vitest";
import type { TripRoute } from "../../types";
import { etaMinutes, inWords, minutesOf, pickRoute, timeline } from "../driverTrip";

const route = (name: string, stops: [string, string | null, string | null][]): TripRoute => ({
  name,
  from: null,
  to: null,
  morningStart: null,
  afternoonStart: null,
  stops: stops.map(([n, pickupTime, dropTime]) => ({ name: n, pickupTime, dropTime })),
});
const MORNING = route("Arera Colony to School", [["Arera Colony", "07:10", "14:40"], ["Shahpura", "07:25", null], ["School gate", "07:50", null]]);

describe("a driver's trip in words", () => {
  it("reads a 24-hour time as minutes since midnight", () => {
    expect(minutesOf("07:10")).toBe(430);
    expect(minutesOf(null)).toBeNull();
  });

  it("marks the first stop as the start, the last as the end, and the next one the bus has not reached by its time", () => {
    const list = timeline(MORNING, minutesOf("07:15")!);
    expect(list.map((s) => [s.name, s.kind, s.next])).toEqual([["Arera Colony", "start", false], ["Shahpura", "stop", true], ["School gate", "end", false]]);
    expect(list[1].time).toBe("07:25");
  });

  it("has no next stop once every time has passed", () => {
    expect(timeline(MORNING, minutesOf("08:00")!).some((s) => s.next)).toBe(false);
  });

  it("works out the minutes to the last stop, and none once it has passed", () => {
    expect(etaMinutes(MORNING, minutesOf("07:45")!)).toBe(5);
    expect(etaMinutes(MORNING, minutesOf("07:50")!)).toBeNull();
    expect(etaMinutes(route("No times", [["A", null, null]]), 0)).toBeNull();
  });

  it("takes the route that still has a stop ahead, else the first one", () => {
    const evening = route("School to Arera", [["School gate", "14:30", null], ["Arera Colony", "15:00", null]]);
    expect(pickRoute([MORNING, evening], minutesOf("10:00")!)).toBe(evening);
    expect(pickRoute([MORNING, evening], minutesOf("16:00")!)).toBe(MORNING);
    expect(pickRoute([], 0)).toBeNull();
  });

  it("says a wait the way a person does", () => {
    expect(inWords(1)).toBe("~1 min");
    expect(inWords(45)).toBe("~45 min");
    expect(inWords(65)).toBe("~1 hr 5 min");
    expect(inWords(120)).toBe("~2 hr");
  });
});
