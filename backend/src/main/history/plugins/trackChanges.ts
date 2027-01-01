import { AsyncLocalStorage } from "node:async_hooks";
import { Types, type Query, type Schema } from "mongoose";

/**
 * "Pehle kya tha, ab kya hai" (2026-12-08, docs/history.md > Before and after). While a save request runs, every school record it changes
 * is compared with how it was, field by field, and the History panel shows "Mobile: 98… → 97…". It is applied by tenantScope to every
 * school's model, so a new module is tracked without doing anything.
 *
 * The request is known through an AsyncLocalStorage that recordHistory opens for a save and closes when the answer goes out. Outside it
 * (a read, a script, a job, anything after the answer) these hooks do nothing and cost nothing.
 */

/** One field of one record that a save changed; the values are still raw (ids turn into names when the log is written). */
export interface RawChange {
  model: string;
  id: string;
  key: string;
  from: unknown;
  to: unknown;
}

export interface SaveStore {
  open: boolean;
  changes: RawChange[];
  /** How many updates were looked at before and after: a request that changes hundreds of rows is not read twice over. */
  looked: number;
}

export const saveContext = new AsyncLocalStorage<SaveStore>();

/** Records that are not the school's data but its machinery: the log itself, the bell, messages, counters. */
const NOT_TRACKED = new Set(["ChangeLog", "Notification", "ChatMessage", "ChatBlock", "ChatReport", "AdmissionCounter", "PhoneUpload"]);
/**
 * What says nothing to a person: ids of the record itself, the school, the times Mongoose keeps, lower-cased copies ("nameKey"), and who gave a thing
 * and when (the 15 minutes of docs/requests.md) with the marks' own record of changes.
 */
const SKIP_KEY = /^(_id|__v|tenantId|createdAt|updatedAt|givenAt|givenBy|taughtAt|taughtBy|homeworkAt|homeworkBy|markLog)$|Key$/;
const MAX_DOCS = 20;
const MAX_LOOKS = 40;
export const MAX_CHANGES = 60;
/** An array of objects up to this long is compared item by item ("guardians › 2 › relation"); a longer one as a whole. */
const MAX_ITEMS = 10;

const open = (): SaveStore | null => {
  const store = saveContext.getStore();
  return store?.open ? store : null;
};

const isPlain = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value) && !(value instanceof Date) && !(value instanceof Types.ObjectId) && !Buffer.isBuffer(value) && (value as { _bsontype?: string })._bsontype === undefined;

/** Ids as text and dates as instants, so two reads of the same value compare equal. */
function plain(value: unknown): unknown {
  if (value instanceof Types.ObjectId || (value as { _bsontype?: string } | null)?._bsontype === "ObjectId") return String(value);
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(plain);
  if (isPlain(value)) return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, plain(v)]));
  return value;
}

/** "address › city": one key per leaf, three levels deep; arrays of objects item by item while short. */
function flatten(value: unknown, prefix: string, depth: number, out: Map<string, unknown>): void {
  if (isPlain(value) && depth < 3) {
    for (const [k, v] of Object.entries(value)) if (!SKIP_KEY.test(k)) flatten(v, prefix ? `${prefix} › ${k}` : k, depth + 1, out);
    return;
  }
  if (Array.isArray(value) && value.length <= MAX_ITEMS && value.some(isPlain) && depth < 3) {
    out.set(`${prefix} › count`, value.length);
    value.forEach((item, i) => flatten(item, `${prefix} › ${i + 1}`, depth + 1, out));
    return;
  }
  out.set(prefix, value);
}

/** The fields that differ between two versions of one record. */
export function diffRecords(model: string, id: string, before: unknown, after: unknown): RawChange[] {
  const a = new Map<string, unknown>();
  const b = new Map<string, unknown>();
  flatten(plain(before), "", 0, a);
  flatten(plain(after), "", 0, b);
  const changes: RawChange[] = [];
  for (const key of new Set([...a.keys(), ...b.keys()])) {
    const from = a.get(key) ?? null;
    const to = b.get(key) ?? null;
    const same = JSON.stringify(from) === JSON.stringify(to) || ((from === "" || from === null) && (to === "" || to === null));
    if (!same) changes.push({ model, id, key, from, to });
  }
  return changes;
}

function keep(store: SaveStore, changes: RawChange[]): void {
  const room = MAX_CHANGES - store.changes.length;
  if (room > 0) store.changes.push(...changes.slice(0, room));
}

const namesOneSchool = (filter: unknown): filter is { tenantId: unknown } => {
  const tenantId = (filter as { tenantId?: unknown } | null)?.tenantId;
  return tenantId instanceof Types.ObjectId || (typeof tenantId === "string" && /^[a-f\d]{24}$/i.test(tenantId));
};

const UPDATES = ["updateOne", "updateMany", "findOneAndUpdate", "replaceOne"] as const;
type Tracked = Query<unknown, unknown> & { _historyBefore?: Record<string, unknown>[] };

export function trackChanges(schema: Schema): void {
  // A record read during a save is remembered as it was, so doc.save() can say what it changed.
  schema.post("init", function (this: { $locals: Record<string, unknown>; toObject: (o: object) => unknown; constructor: { modelName?: string } }) {
    if (!open() || NOT_TRACKED.has(this.constructor.modelName ?? "")) return;
    this.$locals.historyBefore = this.toObject({ depopulate: true, virtuals: false, getters: false });
  });

  schema.pre("save", function (this: { isNew: boolean; _id: unknown; $locals: Record<string, unknown>; toObject: (o: object) => unknown; constructor: { modelName?: string } }) {
    const store = open();
    const model = this.constructor.modelName ?? "";
    if (!store || this.isNew || NOT_TRACKED.has(model) || this.$locals.historyBefore === undefined) return;
    const now = this.toObject({ depopulate: true, virtuals: false, getters: false });
    keep(store, diffRecords(model, String(this._id), this.$locals.historyBefore, now));
    this.$locals.historyBefore = now;
  });

  // Model.updateOne(...) and friends: read the records before, and again after.
  schema.pre([...UPDATES], { query: true, document: false }, async function (this: Tracked) {
    const store = open();
    if (!store || NOT_TRACKED.has(this.model.modelName) || store.looked >= MAX_LOOKS || store.changes.length >= MAX_CHANGES) return;
    const filter = this.getFilter();
    if (!namesOneSchool(filter)) return;
    store.looked += 1;
    const many = (this as unknown as { op: string }).op === "updateMany";
    const docs = await this.model.find(filter).limit(many ? MAX_DOCS + 1 : 1).lean<Record<string, unknown>[]>();
    if (docs.length > 0 && docs.length <= MAX_DOCS) this._historyBefore = docs;
  });

  schema.post([...UPDATES], { query: true, document: false }, async function (this: Tracked) {
    const store = open();
    const before = this._historyBefore;
    if (!store || !before) return;
    const filter = this.getFilter() as { tenantId: unknown };
    const after = await this.model.find({ tenantId: filter.tenantId, _id: { $in: before.map((d) => d._id) } }).lean<Record<string, unknown>[]>();
    const byId = new Map(after.map((d) => [String(d._id), d]));
    for (const old of before) {
      const now = byId.get(String(old._id));
      if (now) keep(store, diffRecords(this.model.modelName, String(old._id), old, now));
    }
  });
}
