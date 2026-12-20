import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { everything, staleForAreas } from "../liveData";

/** A screen nobody has to refresh: every cached read is reached by some module's signal, and every module of the API is known here. */

/** Pushed to their own people on the same line, not by "something changed". */
const PUSHED = ["chatApi", "notificationsApi"];
/** Read on a clock by its page: how long somebody has had the software open changes by the minute. */
const CLOCKED = ["loginActivityApi"];
/** Modules whose saves change no screen of anybody else, or that only read (backend/src/realtime/dataChanges.ts). */
const SILENT = ["auth", "notifications", "chat", "parent-auth", "phone-uploads", "public", "login-activity", "dashboard", "history", "shared"];

const slices = resolve(__dirname, "../../redux/api");

describe("live screens miss nothing", () => {
  it("every tag of every cached read is marked stale by some change", () => {
    const reached = new Map<string, Set<string>>();
    for (const [slice, tags] of everything()) reached.set(slice, new Set([...(reached.get(slice) ?? []), ...tags]));
    const missed: string[] = [];
    for (const file of readdirSync(slices).filter((f) => f.endsWith("Api.ts"))) {
      const slice = file.replace(".ts", "");
      if (PUSHED.includes(slice) || CLOCKED.includes(slice)) continue;
      const declared = /tagTypes:\s*\[([^\]]*)\]/.exec(readFileSync(resolve(slices, file), "utf8"))?.[1].match(/\w+/g) ?? [];
      for (const tag of declared) if (!reached.get(slice)?.has(tag)) missed.push(`${slice}: ${tag}`);
    }
    expect(missed).toEqual([]);
  });

  it("every module of the API is in the map, or is named as silent", () => {
    const routes = readFileSync(resolve(__dirname, "../../../../backend/src/routes/index.ts"), "utf8");
    const modules = [...routes.matchAll(/router\.use\("\/([\w-]+)"/g)].map((m) => m[1]);
    expect(modules.length).toBeGreaterThan(30);
    expect(modules.filter((area) => !SILENT.includes(area) && staleForAreas([area]).length === 0)).toEqual([]);
  });

  const read = (area: string) => staleForAreas([area]).map(([slice]) => slice);

  it("a role change asked or answered reaches the role shown and the platform team's list", () => {
    expect(read("role-change")).toContain("roleChangeApi");
    expect(read("tenants")).toEqual(expect.arrayContaining(["roleChangeApi", "tenantApi", "profileApi", "onboardingApi"]));
  });
});
