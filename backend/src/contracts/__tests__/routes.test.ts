import { existsSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it, vi } from "vitest";
import app from "../../app";
import { requireAuth, requireAuthLoose, requireSuperAdmin } from "../../middleware/auth";
import { requireSubscriber } from "../../middleware/permission";
import * as limits from "../../middleware/rateLimit";
import { listRoutes } from "../../test/routeList";

/**
 * Every address of the API and everything a request passes on its way (__snapshots__/routes.txt): sign-in, roles and permissions, limits,
 * checks and the controller that answers. The web app and the phone apps already in people's hands call these, so a clean-up of the code
 * must not remove, rename, reorder or re-guard any of them.
 * A change that is meant: `npm run test:contracts -- -u`, and read the difference before committing it.
 *
 * Every step is written down; one with no name is "(unnamed)", so it cannot go missing quietly. A check made inside a controller or a
 * service is not a step, and is not in this list.
 */

/** A step made by a factory (`requireRole(...)`) says nothing about itself, so each factory is wrapped to write its words on it. */
const tag = vi.hoisted(() => {
  const list = (words: readonly string[]) => [...words].sort().join(", ");
  return {
    list,
    with: <T extends object>(step: T, words: string) => Object.assign(step, { words }),
    of: (step: unknown) => (step as { words?: string }).words,
  };
});

vi.mock("../../middleware/auth", async (importOriginal) => {
  const real = await importOriginal<typeof import("../../middleware/auth")>();
  return {
    ...real,
    requireRole: (...roles: Parameters<typeof real.requireRole>) => tag.with(real.requireRole(...roles), `role(${tag.list(roles)})`),
  };
});

vi.mock("../../middleware/permission", async (importOriginal) => {
  const real = await importOriginal<typeof import("../../middleware/permission")>();
  const wordsOf = (check: unknown) => tag.of(check) ?? "(unnamed)";
  return {
    ...real,
    requirePermission: (...keys: string[]) => tag.with(real.requirePermission(...keys), `permission(${tag.list(keys)})`),
    requireSchoolPermission: (...keys: string[]) => tag.with(real.requireSchoolPermission(...keys), `school-permission(${tag.list(keys)})`),
    requireAdminOrGranted: (...keys: string[]) => tag.with(real.requireAdminOrGranted(...keys), `admin-or-granted(${tag.list(keys)})`),
    requirePickupPermission: (...keys: string[]) => tag.with(real.requirePickupPermission(...keys), `pickup-permission(${tag.list(keys)})`),
    requireRoleOrPermission: (roles: readonly string[], ...keys: string[]) =>
      tag.with(real.requireRoleOrPermission(roles, ...keys), `role(${tag.list(roles)}) or permission(${tag.list(keys)})`),
    requireAny: (...checks: Parameters<typeof real.requireAny>) => tag.with(real.requireAny(...checks), `any(${checks.map(wordsOf).join(" | ")})`),
    requireAll: (...checks: Parameters<typeof real.requireAll>) => tag.with(real.requireAll(...checks), `all(${checks.map(wordsOf).join(" & ")})`),
    requireWhen: (...[when, check]: Parameters<typeof real.requireWhen>) => tag.with(real.requireWhen(when, check), `sometimes(${wordsOf(check)})`),
  };
});

vi.mock("../../middleware/captcha", async (importOriginal) => {
  const real = await importOriginal<typeof import("../../middleware/captcha")>();
  return {
    ...real,
    requireCaptcha: (options?: Parameters<typeof real.requireCaptcha>[0]) =>
      tag.with(real.requireCaptcha(options), options?.allowApp ? "captcha (the apps send their key)" : "captcha"),
  };
});

vi.mock("../../middleware/validate", async (importOriginal) => {
  const real = await importOriginal<typeof import("../../middleware/validate")>();
  return {
    ...real,
    validate: (...[schema, target]: Parameters<typeof real.validate>) => tag.with(real.validate(schema, target), `validate(${target ?? "body"})`),
  };
});

// Two checks a controller builds for a route: their words say what each was built with.
vi.mock("../../main/students/controllers/students.controller", async (importOriginal) => {
  const real = await importOriginal<typeof import("../../main/students/controllers/students.controller")>();
  return {
    ...real,
    validateForSchool: (...[schemaFor, classFrom]: Parameters<typeof real.validateForSchool>) =>
      // The schema is named later, by the name it is exported under.
      Object.assign(tag.with(real.validateForSchool(schemaFor, classFrom), `validateForSchool${classFrom ? `, class from ${classFrom}` : ""}`), { uses: schemaFor }),
  };
});

vi.mock("../../main/profile/controllers/profile.controller", async (importOriginal) => {
  const real = await importOriginal<typeof import("../../main/profile/controllers/profile.controller")>();
  return {
    ...real,
    savePersonPhoto: (editKey: string) => tag.with(real.savePersonPhoto(editKey), `profile.savePersonPhoto(replacing needs ${editKey})`),
  };
});

const srcDir = resolve(__dirname, "../..");
const filesIn = (dir: string) => (existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".ts")).sort().map((f) => join(dir, f)) : []);

/** The name each exported function is known by: "students.studentExists" for a module's, "importFile" for a shared one. */
async function exportedNames(): Promise<Map<unknown, string>> {
  const modules = readdirSync(join(srcDir, "main")).sort();
  const files = [
    ...filesIn(join(srcDir, "middleware")).map((file) => ({ file, prefix: "" })),
    ...modules.flatMap((module) =>
      ["controllers", "schemas", "services"].flatMap((folder) => filesIn(join(srcDir, "main", module, folder)).map((file) => ({ file, prefix: `${module}.` })))
    ),
  ];
  const names = new Map<unknown, string>();
  for (const { file, prefix } of files) {
    const exported = (await import(pathToFileURL(file).href)) as Record<string, unknown>;
    for (const [name, value] of Object.entries(exported)) if (typeof value === "function" && !names.has(value)) names.set(value, `${prefix}${name}`);
  }
  return names;
}

async function describeRoutes(): Promise<string> {
  const names = await exportedNames();
  // The guards that are one function each say what they let through, not their name in the code.
  names.set(requireAuth, "signed-in").set(requireAuthLoose, "signed-in (school not yet approved is fine)");
  names.set(requireSuperAdmin, "super-admin").set(requireSubscriber, "subscriber");
  for (const [name, limiter] of Object.entries(limits)) names.set(limiter, name);
  const stepOf = (handler: unknown) => {
    const { uses } = handler as { uses?: unknown };
    const words = tag.of(handler) ?? names.get(handler) ?? ((handler as { name: string }).name || "(unnamed)");
    return uses ? `${words} (${names.get(uses) ?? "(unnamed)"})` : words;
  };

  const routes = listRoutes(app).map((r) => ({ address: `${r.method.toUpperCase()} ${r.path}`, path: r.path, steps: r.handlers.map(stepOf) }));
  // What every API address passes first is written once at the top, not on each line.
  const api = routes.filter((r) => r.path.startsWith("/api/v1/"));
  let shared = 0;
  while (api.every((r) => r.steps[shared] !== undefined && r.steps[shared] === api[0].steps[shared])) shared += 1;

  const lines = routes.map((r) => `${r.address}  [${(r.path.startsWith("/api/v1/") ? r.steps.slice(shared) : r.steps).join("; ")}]`);
  return [`Every /api/v1 address first passes: ${api[0].steps.slice(0, shared).join("; ")}`, "", ...lines, ""].join("\n");
}

describe("the API's addresses", () => {
  it("are all there, in the same order, behind the same checks", async () => {
    // The general limit is on every API address, whatever else changes.
    const open = listRoutes(app).filter((r) => r.path.startsWith("/api/v1/") && !r.handlers.includes(limits.apiLimiter));
    expect(open.map((r) => r.path)).toEqual([]);
    await expect(await describeRoutes()).toMatchFileSnapshot("__snapshots__/routes.txt");
  });
});
