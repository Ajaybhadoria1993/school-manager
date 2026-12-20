import { readdirSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import mongoose, { type Schema, type SchemaType } from "mongoose";
import { describe, expect, it } from "vitest";

/**
 * The shape of the database, as the models declare it (__snapshots__/database.json): collection names, every field with its rules (allowed
 * values, limits, defaults) and every index. The data already saved depends on these, and the server drops any index a model no longer
 * declares when it starts (server.ts syncIndexes). So a clean-up of the code must leave this file as it is.
 * A change that is meant: `npm run test:contracts -- -u`, and read the difference before committing it.
 */

const modulesDir = resolve(__dirname, "../../main");

/** Every file src/main/<module>/models/*.ts, so a model that nothing else imports is listed too. */
async function loadAllModels(): Promise<void> {
  const files = readdirSync(modulesDir)
    .map((module) => join(modulesDir, module, "models"))
    .filter((dir) => existsSync(dir))
    .flatMap((dir) => readdirSync(dir).map((file) => join(dir, file)))
    .filter((file) => file.endsWith(".ts"));
  for (const file of files) await import(pathToFileURL(file).href);
}

/** The rules of a field that decide what may be saved in it. */
const RULES = ["required", "unique", "immutable", "ref", "enum", "min", "max", "minlength", "maxlength", "match", "trim", "lowercase", "uppercase", "default", "validate", "select"];

/** What Mongoose knows of a field beyond its public typings: the items of a list, the values of a map, the fields of a nested record. */
type Field = SchemaType & { schema?: Schema; caster?: Field; $__schemaType?: Field; options: Record<string, unknown>; validators: { type?: string }[] };

function plain(value: unknown): unknown {
  if (value instanceof RegExp) return value.toString(); // with its flags
  // A rule or a default worked out by code: that there is one is all that can be written down.
  if (typeof value === "function") return "(code)";
  if (Array.isArray(value)) return value.map(plain);
  if (value && Object.getPrototypeOf(value) === Object.prototype) return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, plain(v)]));
  return value;
}

function describeField(field: Field): object {
  const rules = Object.fromEntries(RULES.filter((rule) => field.options[rule] !== undefined).map((rule) => [rule, plain(field.options[rule])]));
  const items = field.$__schemaType ?? (field.instance === "Array" ? field.caster : undefined);
  // Checks added in code (a `validate` rule, or `schema.path(x).validate(...)`), beside the ones the rules above bring.
  const checks = field.validators.filter((v) => v.type === undefined || v.type === "user defined").length;
  return {
    type: field.instance,
    ...rules,
    ...(checks ? { checks } : {}),
    ...(field.schema ? { fields: describeFields(field.schema) } : items ? { items: describeField(items) } : {}),
  };
}

function describeFields(schema: Schema): Record<string, object> {
  const names = Object.keys(schema.paths).sort();
  return Object.fromEntries(names.map((name) => [name, describeField(schema.paths[name] as Field)]));
}

function describeModel(name: string) {
  const { schema, collection } = mongoose.model(name);
  const options = schema as unknown as { options: Record<string, unknown> };
  const indexes = schema.indexes().map(([keys, settings]) => plain({ keys, ...settings }));
  return {
    model: name,
    collection: collection.collectionName,
    timestamps: options.options.timestamps ?? false,
    optimisticConcurrency: options.options.optimisticConcurrency ?? false,
    indexes: indexes.sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))),
    fields: describeFields(schema),
  };
}

describe("the database", () => {
  it("has the same collections, fields, rules and indexes", async () => {
    await loadAllModels();
    const models = mongoose.modelNames().sort().map(describeModel);
    await expect(`${JSON.stringify(models, null, 2)}\n`).toMatchFileSnapshot("__snapshots__/database.json");
  });
});
