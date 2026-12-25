import { createHash } from "node:crypto";
import { Types, type FilterQuery } from "mongoose";
import { indiaNow } from "../../../utils/clock";
import { logger } from "../../../utils/logger";
import { Tenant } from "../../tenants/models/Tenant";
import { LOG_PAGE, MESSAGE_SOURCES, PAYMENT_SOURCES, type LogKind } from "../constants";
import { SchoolLog, type ISchoolLog } from "../models/SchoolLog";

/** Which logs: one school (or "platform": about no school), one kind, and days from / to (both kept, "2026-12-25"). Nothing given: all. */
export interface LogFilter {
  schoolId?: string;
  kind?: LogKind;
  from?: string;
  to?: string;
}

const MAX_TEXT = 300;
const short = (text: string) => (text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT - 1)}…` : text);
/** "/api/v1/students/6750.../marks" to "/api/v1/students/:id/marks": the same failure on two records is one row. */
const pathOnly = (path: string) => path.replace(/[a-f\d]{24}/gi, ":id").split("?")[0];

/** The school's own record for a medium or a branch. Kept a while: a flood of errors must not ask the database each time. */
const rootCache = new Map<string, { root: string; at: number }>();
async function rootOf(tenantId: string): Promise<string | null> {
  if (!Types.ObjectId.isValid(tenantId)) return null;
  const cached = rootCache.get(tenantId);
  if (cached && Date.now() - cached.at < 10 * 60_000) return cached.root;
  const record = await Tenant.findById(tenantId).select("parentTenantId").lean();
  if (!record) return null;
  const root = record.parentTenantId ? record.parentTenantId.toString() : tenantId;
  if (rootCache.size > 2000) rootCache.clear();
  rootCache.set(tenantId, { root, at: Date.now() });
  return root;
}

function query(filter: LogFilter): FilterQuery<ISchoolLog> {
  const q: FilterQuery<ISchoolLog> = {};
  if (filter.schoolId === "platform") q.tenantId = null;
  else if (filter.schoolId) q.tenantId = new Types.ObjectId(filter.schoolId);
  if (filter.kind) q.kind = filter.kind;
  if (filter.from || filter.to) q.day = { ...(filter.from ? { $gte: filter.from } : {}), ...(filter.to ? { $lte: filter.to } : {}) };
  return q;
}

export class SchoolLogs {
  /** On for a running server (server.ts turns it on with the error sink); tests leave it off, so nothing is written behind their backs. */
  static enabled = false;

  /**
   * Keeps one failure: the same one again the same day counts up. Never throws and never reports itself again (a failure here only goes to the
   * server's log), so it can sit inside `reportError` and the login.
   */
  static async record(entry: { tenantId?: string | Types.ObjectId | null; kind: LogKind; source: string; message: string; detail?: string | null }): Promise<void> {
    if (!SchoolLogs.enabled) return;
    try {
      const tenantId = entry.tenantId ? await rootOf(entry.tenantId.toString()) : null;
      const message = short(entry.message || "Unknown error");
      const detail = entry.detail ? short(entry.detail) : null;
      const fingerprint = createHash("sha1").update([entry.kind, entry.source, message, detail ?? ""].join("|")).digest("hex").slice(0, 20);
      const now = indiaNow();
      await SchoolLog.updateOne(
        { tenantId: tenantId ? new Types.ObjectId(tenantId) : null, fingerprint, day: now.date },
        { $inc: { count: 1 }, $set: { lastAt: now.at }, $setOnInsert: { kind: entry.kind, source: entry.source, message, detail, firstAt: now.at } },
        { upsert: true }
      );
    } catch (err) {
      logger.error("school_log_failed", err);
    }
  }

  /** What `reportError` saw, kept for the school it names: a message not sent, a payment, or else a server error. */
  static fromReport(err: unknown, context?: Record<string, unknown>): void {
    const source = typeof context?.source === "string" ? context.source : context?.path ? "http" : "server";
    const kind: LogKind = MESSAGE_SOURCES.includes(source) ? "message" : PAYMENT_SOURCES.includes(source) ? "payment" : "error";
    const message = err instanceof Error ? `${err.name !== "Error" ? `${err.name}: ` : ""}${err.message}` : String(err);
    const where =
      typeof context?.path === "string"
        ? `${typeof context.method === "string" ? `${context.method} ` : ""}${pathOnly(context.path)}`
        : [context?.step, context?.template].filter((v): v is string => typeof v === "string").join(", ") || null;
    const tenantId = typeof context?.tenantId === "string" || context?.tenantId instanceof Types.ObjectId ? context.tenantId : null;
    void SchoolLogs.record({ tenantId, kind, source, message, detail: where });
  }

  /** A page of logs, latest first, with each school's name. */
  static async list(filter: LogFilter, page: number) {
    const q = query(filter);
    const [rows, total] = await Promise.all([
      SchoolLog.find(q)
        .sort({ lastAt: -1, _id: -1 })
        .skip((page - 1) * LOG_PAGE)
        .limit(LOG_PAGE)
        .lean(),
      SchoolLog.countDocuments(q),
    ]);
    const ids = [...new Set(rows.flatMap((r) => (r.tenantId ? [r.tenantId.toString()] : [])))];
    const names = new Map((await Tenant.find({ _id: { $in: ids } }).select("name").lean()).map((t) => [t._id.toString(), t.name]));
    return {
      items: rows.map((r) => ({
        id: r._id.toString(),
        schoolId: r.tenantId?.toString() ?? null,
        school: r.tenantId ? (names.get(r.tenantId.toString()) ?? "Deleted school") : null,
        kind: r.kind,
        source: r.source,
        message: r.message,
        detail: r.detail,
        day: r.day,
        count: r.count,
        firstAt: r.firstAt,
        lastAt: r.lastAt,
      })),
      total,
      hasMore: page * LOG_PAGE < total,
    };
  }

  /** How many logs the filter takes: the super admin sees it before deleting. */
  static count(filter: LogFilter): Promise<number> {
    return SchoolLog.countDocuments(query(filter));
  }

  /** Deletes for good every log the filter takes (the super admin asked, and saw how many). */
  static async remove(filter: LogFilter): Promise<number> {
    return (await SchoolLog.deleteMany(query(filter))).deletedCount;
  }

  static async removeOne(id: string): Promise<boolean> {
    return (await SchoolLog.deleteOne({ _id: id })).deletedCount === 1;
  }

  /** Logs that came in the last day: the number on the menu. */
  static recent(): Promise<number> {
    return SchoolLog.countDocuments({ lastAt: { $gte: new Date(Date.now() - 24 * 3_600_000) } });
  }
}
