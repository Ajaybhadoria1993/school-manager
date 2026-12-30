import { clockWords } from "../../timetable/time";
import mongoose, { Types } from "mongoose";
import { Student } from "../../students/models/Student";
import { fullName } from "../../students/services/shared";
import { User } from "../../users/models/User";
import { describeSave } from "../../notifications/services/activity";
import { reportError } from "../../../utils/logger";
import { clock } from "../../../utils/clock";
import { AREA_LABELS, FILE_KEY, HIDDEN_KEY, MAX_FIELDS, MAX_RECORD_IDS, MAX_VALUE, PAGE_SIZE, SECRET_KEY } from "../constants";
import { ChangeLog, type ChangeDiff, type ChangeField, type IChangeLog } from "../models/ChangeLog";
import type { RawChange } from "../plugins/trackChanges";

type Data = Record<string, unknown>;
const ID = /^[a-f\d]{24}$/i;
const isId = (value: unknown): boolean => typeof value === "string" && ID.test(value);

/** One save as the middleware saw it. */
export interface SeenSave {
  tenantId: string;
  userId: string;
  method: string;
  /** The address inside /api/v1, without its query: "/students/64.../enrolment". */
  path: string;
  body: Data;
  /** The `data` of the answer (a new record's id is in it). */
  data: Data;
  /** What the answer told the person who saved. */
  said?: string | null;
  /** What the save changed in the school's records, before and after (trackChanges). */
  changes?: RawChange[];
}

export interface HistoryItem {
  id: string;
  at: string;
  by: { name: string; role: string; roleLabel: string | null };
  area: string;
  areaLabel: string;
  did: string;
  detail: string | null;
  link: string | null;
  fields: ChangeField[];
  changes: ChangeDiff[];
}

export interface HistoryQuery {
  areas?: string[];
  record?: string;
  before?: string;
  limit?: number;
}

const short = (text: string) => (text.length > MAX_VALUE ? `${text.slice(0, MAX_VALUE - 1)}…` : text);

function asText(value: unknown): string | null | undefined {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "string") return isId(value) ? undefined : short(value.trim());
  if (typeof value === "number") return String(value);
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) {
    if (value.length === 0) return null;
    if (value.every(isId)) return undefined;
    if (value.length <= 8 && value.every((v) => ["string", "number", "boolean"].includes(typeof v))) return short(value.join(", "));
    return `${value.length} items`;
  }
  return undefined;
}

/**
 * The values a save sent, as "key: value" lines: one level into an object ("address › city"), ids left out (they are the record, kept
 * apart), passwords and files never kept, a personal number kept only as "(hidden)".
 */
export function fieldsOf(body: Data): ChangeField[] {
  const out: ChangeField[] = [];
  const add = (key: string, last: string, value: unknown, depth: number) => {
    if (out.length >= MAX_FIELDS || SECRET_KEY.test(last) || FILE_KEY.test(last)) return;
    if (HIDDEN_KEY.test(last)) return void (value !== null && value !== undefined && value !== "" && out.push({ key, value: "(hidden)" }));
    if (value && typeof value === "object" && !Array.isArray(value) && !(value instanceof Date)) {
      if (depth === 0) for (const [k, v] of Object.entries(value as Data)) add(`${key} › ${k}`, k, v, 1);
      return;
    }
    const text = asText(value);
    if (text !== undefined) out.push({ key, value: text });
  };
  for (const [key, value] of Object.entries(body ?? {})) add(key, key, value, 0);
  return out;
}

/** The records a save touched: the ids in its address, a new record's id, and the ids it named in its body (studentIds...). */
export function recordIdsOf(path: string, body: Data, data: Data): string[] {
  const ids = new Set<string>(path.split("/").filter(isId));
  for (const key of ["id", "_id"]) if (isId(data?.[key])) ids.add(data[key] as string);
  for (const [key, value] of Object.entries(body ?? {})) {
    if (/Id$/.test(key) && isId(value)) ids.add(value as string);
    if (/Ids$/.test(key) && Array.isArray(value)) for (const v of value) if (isId(v)) ids.add(v as string);
  }
  return [...ids].slice(0, MAX_RECORD_IDS);
}

const VERB: Record<string, string> = { POST: "saved", PUT: "changed", PATCH: "changed", DELETE: "removed" };

/** A save no rule names, in plain words: "changed special days" (the module is shown beside it). */
export function plainWords(method: string, path: string): string {
  const words = path.split("/").slice(2).filter((part) => part && !isId(part)).map((part) => part.replace(/[-_]+/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase());
  const verb = VERB[method] ?? "saved";
  const area = AREA_LABELS[path.split("/")[1] ?? ""] ?? path.split("/")[1] ?? "";
  return words.length > 0 ? `${verb} ${words.join(" › ")}` : `${verb} in ${area}`;
}

const nameInBody = (body: Data): string | null => {
  for (const key of ["name", "title", "childName", "parentName"]) if (typeof body?.[key] === "string" && (body[key] as string).trim()) return short((body[key] as string).trim());
  const both = [body?.firstName, body?.lastName].filter((v) => typeof v === "string" && v.trim()).join(" ");
  return both || null;
};

/** The records a change can point at, and how each is named: a class moved shows "Class 5 → Class 6", not two ids. */
const NAMED: readonly [model: string, fields: string][] = [
  ["SchoolClass", "name"],
  ["Section", "name"],
  ["Department", "name"],
  ["AcademicYear", "name"],
  ["Subject", "name"],
  ["Teacher", "name"],
  ["StaffMember", "name"],
  ["Student", "firstName lastName"],
  ["Guardian", "name"],
  ["TransportRoute", "name"],
  ["CrewMember", "name"],
  ["Vehicle", "number registrationNumber"],
];

async function namesOf(tenantId: Types.ObjectId, ids: string[]): Promise<Map<string, string>> {
  const names = new Map<string, string>();
  if (ids.length === 0) return names;
  const wanted = ids.map((id) => new Types.ObjectId(id));
  await Promise.all(
    NAMED.filter(([model]) => mongoose.modelNames().includes(model)).map(async ([model, fields]) => {
      const rows = await mongoose.model(model).find({ tenantId, _id: { $in: wanted } }).select(fields).lean<Record<string, unknown>[]>();
      for (const row of rows) {
        const name = fields.split(" ").map((f) => row[f]).filter((v) => typeof v === "string" && v.trim()).join(" ");
        if (name) names.set(String(row._id), name);
      }
    })
  );
  return names;
}

const MIDNIGHT = /^\d{4}-\d{2}-\d{2}T00:00:00(\.000)?Z$/;
const INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

/** A value of a record as a person reads it: a name for an id, a day for a date, "Yes" / "No". */
export function readable(value: unknown, names: Map<string, string>): string | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "string") {
    if (isId(value)) return names.get(value) ?? "(another record)";
    if (MIDNIGHT.test(value)) return value.slice(0, 10);
    if (INSTANT.test(value) && !Number.isNaN(Date.parse(value))) {
      return new Date(value).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" });
    }
    // A time of the day ("13:00") with AM / PM, as everywhere.
    return short(clockWords(value));
  }
  if (typeof value === "number") return String(value);
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (Array.isArray(value)) {
    if (value.length === 0) return null;
    if (value.length <= 8 && value.every((v) => ["string", "number", "boolean"].includes(typeof v))) return short(value.map((v) => readable(v, names) ?? "").join(", "));
    return `${value.length} items`;
  }
  return "(changed)";
}

/** "SchoolClass" → "School class". */
const modelWord = (model: string) => model.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^(w)(.*)$/, (_m, a: string, b: string) => a + b.toLowerCase());

/** Before → after in words, the secrets left out and a personal number hidden; a change that reads the same both ways is dropped. */
export async function readableChanges(tenantId: Types.ObjectId, raw: RawChange[]): Promise<ChangeDiff[]> {
  const ids = new Set<string>();
  const visit = (v: unknown) => (Array.isArray(v) ? v.forEach(visit) : isId(v) && ids.add(v as string));
  for (const c of raw) {
    visit(c.from);
    visit(c.to);
  }
  const names = await namesOf(tenantId, [...ids]);
  const out: ChangeDiff[] = [];
  for (const c of raw) {
    const last = c.key.split(" › ").filter((part) => !/^d+$/.test(part)).pop() ?? c.key;
    if (SECRET_KEY.test(last) || FILE_KEY.test(last)) continue;
    const model = modelWord(c.model);
    if (HIDDEN_KEY.test(last)) {
      out.push({ model, key: c.key, from: c.from ? "(hidden)" : null, to: c.to ? "(hidden)" : null });
      continue;
    }
    const from = readable(c.from, names);
    const to = readable(c.to, names);
    if (from !== to) out.push({ model, key: c.key, from, to });
  }
  return out;
}

const pending = new Set<Promise<void>>();

export class HistoryService {
  /** Keeps one save. Never throws: a log that could not be written must not undo or slow the save. */
  static later(save: SeenSave): void {
    const run = (async () => {
      try {
        await HistoryService.record(save);
      } catch (err) {
        reportError(err, { source: "history", tenantId: save.tenantId });
      }
    })();
    pending.add(run);
    void run.finally(() => pending.delete(run));
  }

  /** Resolves once every log under way is written (tests). */
  static async idle(): Promise<void> {
    while (pending.size > 0) await Promise.allSettled([...pending]);
  }

  static async record(save: SeenSave): Promise<void> {
    const school = new Types.ObjectId(save.tenantId);
    const named = describeSave(save.method, save.path, save.body, save.data, save.said ?? null);
    const [actor, student] = await Promise.all([
      User.findById(save.userId).select("name role roleLabel").lean(),
      named?.studentId ? Student.findOne({ tenantId: school, _id: new Types.ObjectId(named.studentId) }).select("firstName lastName").lean() : null,
    ]);
    if (!actor) return;
    const changes = await readableChanges(school, save.changes ?? []);
    const detail = [student ? fullName(student) : null, named?.detail ?? (named ? null : nameInBody(save.body))].filter(Boolean).join(" · ") || null;
    await ChangeLog.create({
      tenantId: school,
      at: clock.now(),
      by: { userId: actor._id, name: actor.name, role: actor.role, roleLabel: actor.roleLabel ?? null },
      method: save.method,
      path: save.path,
      area: save.path.split("/")[1] ?? "",
      did: named?.did ?? plainWords(save.method, save.path),
      detail,
      link: named?.link ?? null,
      recordIds: [...new Set([...recordIdsOf(save.path, save.body, save.data), ...(save.changes ?? []).map((c) => c.id).filter(isId)])].slice(0, MAX_RECORD_IDS).map((id) => new Types.ObjectId(id)),
      fields: fieldsOf(save.body),
      changes,
    });
  }

  /** The newest first, one page at a time (`before` is the last id of the page above). */
  static async list(tenantId: string, query: HistoryQuery): Promise<{ items: HistoryItem[]; hasMore: boolean }> {
    const limit = Math.min(query.limit ?? PAGE_SIZE, 100);
    const filter: Record<string, unknown> = { tenantId: new Types.ObjectId(tenantId) };
    if (query.areas && query.areas.length > 0) filter.area = { $in: query.areas };
    if (query.record) filter.recordIds = new Types.ObjectId(query.record);
    if (query.before) filter._id = { $lt: new Types.ObjectId(query.before) };
    const rows = await ChangeLog.find(filter).sort({ _id: -1 }).limit(limit + 1).lean<IChangeLog[]>();
    return { items: rows.slice(0, limit).map(toItem), hasMore: rows.length > limit };
  }
}

function toItem(row: IChangeLog): HistoryItem {
  return {
    id: row._id.toString(),
    at: row.at.toISOString(),
    by: { name: row.by.name, role: row.by.role, roleLabel: row.by.roleLabel ?? null },
    area: row.area,
    areaLabel: AREA_LABELS[row.area] ?? row.area,
    did: row.did,
    detail: row.detail ?? null,
    link: row.link ?? null,
    fields: row.fields ?? [],
    changes: row.changes ?? [],
  };
}
