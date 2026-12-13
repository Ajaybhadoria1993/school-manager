import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { dayDate, dayText, readYearOf, runningYearOf, type MoneyYear } from "../../accounts/services/yearOf";
import { todayInIndia } from "../../students/schemas/students.schemas";
import { personOf } from "../../users/services/personOf";
import { DAYS_BEFORE_SESSION, EXPENSES_PER_PAGE, EXPENSE_HEADS, EXPENSE_MODES } from "../constants";
import { Expense, type IExpense } from "../models/Expense";
import { ExpenseCounter } from "../models/ExpenseCounter";
import { Vendor, type IVendor } from "../models/Vendor";
import type { CancelInput, ExpenseInput, ListQuery, VendorInput } from "../schemas/expenses.schemas";

const asId = (id: string | Types.ObjectId) => new Types.ObjectId(id.toString());
const DAY_MS = 86_400_000;
const invalid = (path: string, message: string) => ApiError.badRequest("Validation failed", "VALIDATION_ERROR", [{ path, message }]);
const EXPENSE_NOT_FOUND = () => ApiError.notFound("That expense is not here", "EXPENSE_NOT_FOUND");
const VENDOR_NOT_FOUND = () => ApiError.notFound("That vendor is not here", "VENDOR_NOT_FOUND");
const round = (n: number) => Math.round(n * 100) / 100;
const escapeRx = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const expenseDto = (e: IExpense) => ({
  id: e._id.toString(),
  number: e.number,
  date: dayText(e.date),
  head: e.head,
  title: e.title,
  vendorId: e.vendorId?.toString() ?? null,
  vendorName: e.vendorName,
  amount: e.amount,
  mode: e.mode,
  reference: e.reference,
  billNumber: e.billNumber,
  note: e.note,
  createdBy: e.createdBy.name,
  status: e.cancelled ? ("cancelled" as const) : ("valid" as const),
  cancelled: e.cancelled ? { at: e.cancelled.at.toISOString(), by: e.cancelled.by.name, reason: e.cancelled.reason } : null,
});
export type ExpenseDto = ReturnType<typeof expenseDto>;

export const vendorDto = (v: IVendor) => ({ id: v._id.toString(), name: v.name, mobile: v.mobile, address: v.address, gstin: v.gstin, note: v.note, active: v.active });

async function nextNumber(school: Types.ObjectId, year: MoneyYear) {
  const take = () => ExpenseCounter.findOneAndUpdate({ tenantId: school, academicYearId: year._id }, { $inc: { seq: 1 } }, { upsert: true, new: true, setDefaultsOnInsert: true }).lean();
  const counter = await take().catch((err: { code?: number }) => {
    if (err.code !== 11000) throw err;
    return take();
  });
  return { seq: counter!.seq, number: `EXP/${year.name}/${String(counter!.seq).padStart(4, "0")}` };
}

export class ExpensesService {
  /** The choices of the Add expense window: the heads, the ways to pay and the vendors still in use. */
  static async options(tenantId: string) {
    const vendors = await Vendor.find({ tenantId: asId(tenantId), active: true }).sort({ nameKey: 1 }).lean<IVendor[]>();
    return { heads: EXPENSE_HEADS, modes: EXPENSE_MODES, vendors: vendors.map((v) => ({ id: v._id.toString(), name: v.name })) };
  }

  static async create(tenantId: string, userId: string, input: ExpenseInput) {
    const school = asId(tenantId);
    // A vendor that is not the school's is "not found" before anything else of the request is looked at.
    const vendor = input.vendorId ? await Vendor.findOne({ tenantId: school, _id: input.vendorId }).lean<IVendor>() : null;
    if (input.vendorId && !vendor) throw VENDOR_NOT_FOUND();
    const year = await runningYearOf(school);
    const earliest = dayText(new Date(year.startDate.getTime() - DAYS_BEFORE_SESSION * DAY_MS));
    if (input.date < earliest) throw invalid("date", `Choose a day nearer to ${year.name}`);
    if (input.date > todayInIndia()) throw invalid("date", "The date cannot be in the future");
    if (vendor && !vendor.active) throw invalid("vendorId", "This vendor is not in use. Make it active first");
    const vendorName = vendor?.name ?? null;
    // The same bill of the same vendor typed twice is a slip (QA 2026-12-12); a cancelled one may be typed again.
    if (vendor && input.billNumber) {
      const twin = await Expense.findOne({ tenantId: school, vendorId: vendor._id, billNumber: new RegExp(`^${input.billNumber.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i"), cancelled: null }).select("number billNumber").lean<{ number: string; billNumber: string }>();
      if (twin) throw ApiError.conflict(`Bill ${twin.billNumber} of ${vendor.name} is already entered (${twin.number})`, "EXPENSE_BILL_EXISTS");
    }
    const { seq, number } = await nextNumber(school, year);
    const made = await Expense.create({
      tenantId: school,
      academicYearId: year._id,
      seq,
      number,
      date: dayDate(input.date),
      head: input.head,
      title: input.title,
      vendorId: input.vendorId ? asId(input.vendorId) : null,
      vendorName,
      amount: input.amount,
      mode: input.mode,
      reference: input.reference ?? null,
      billNumber: input.billNumber ?? null,
      note: input.note ?? null,
      createdBy: await personOf(userId),
      cancelled: null,
    });
    return expenseDto(made.toObject<IExpense>());
  }

  static async get(tenantId: string, id: string) {
    const found = await Expense.findOne({ tenantId: asId(tenantId), _id: id }).lean<IExpense>();
    if (!found) throw EXPENSE_NOT_FOUND();
    return expenseDto(found);
  }

  /** A wrong expense is cancelled with its reason, never deleted: it stays crossed out and no longer counts. */
  static async cancel(tenantId: string, userId: string, id: string, input: CancelInput) {
    const school = asId(tenantId);
    const by = await personOf(userId);
    const done = await Expense.findOneAndUpdate({ tenantId: school, _id: id, cancelled: null }, { $set: { cancelled: { at: new Date(), by, reason: input.reason } } }, { new: true }).lean<IExpense>();
    if (!done) {
      const exists = await Expense.exists({ tenantId: school, _id: id });
      if (!exists) throw EXPENSE_NOT_FOUND();
      throw ApiError.conflict("This expense is already cancelled", "EXPENSE_CANCELLED");
    }
    return expenseDto(done);
  }

  /** The filter of a list: the session being looked at (or the days asked inside it), the head, the vendor, and words in the details. */
  static async filterFor(school: Types.ObjectId, q: Omit<ListQuery, "page">) {
    const year = await readYearOf(school);
    const filter: Record<string, unknown> = { tenantId: school, academicYearId: year._id };
    const range: Record<string, Date> = {};
    if (q.from) range.$gte = dayDate(q.from);
    if (q.to) range.$lte = dayDate(q.to);
    if (Object.keys(range).length) filter.date = range;
    if (q.head) filter.head = q.head;
    if (q.vendorId) filter.vendorId = asId(q.vendorId);
    if (q.mode) filter.mode = q.mode;
    if (q.show === "valid") filter.cancelled = null;
    if (q.show === "cancelled") filter.cancelled = { $ne: null };
    if (q.q) {
      const rx = new RegExp(escapeRx(q.q), "i");
      filter.$or = [{ title: rx }, { vendorName: rx }, { number: rx }, { billNumber: rx }];
    }
    return { filter, year };
  }

  static async list(tenantId: string, q: ListQuery) {
    const school = asId(tenantId);
    // A school that has no session yet has spent nothing: an empty list, not an error.
    const found = await ExpensesService.filterFor(school, q).catch((err: { code?: string }) => (err.code === "NO_ACADEMIC_YEAR" ? null : Promise.reject(err)));
    if (!found) return { year: null, items: [], total: 0, page: q.page, hasMore: false, spent: 0, count: 0, byHead: [] };
    const { filter, year } = found;
    const validOnly = { ...filter, cancelled: null };
    const [items, total, byHead] = await Promise.all([
      Expense.find(filter)
        .sort({ date: -1, seq: -1 })
        .skip((q.page - 1) * EXPENSES_PER_PAGE)
        .limit(EXPENSES_PER_PAGE)
        .lean<IExpense[]>(),
      Expense.countDocuments(filter),
      Expense.aggregate<{ _id: string; amount: number; count: number }>([{ $match: validOnly }, { $group: { _id: "$head", amount: { $sum: "$amount" }, count: { $sum: 1 } } }]),
    ]);
    const heads = byHead.map((h) => ({ head: h._id, amount: round(h.amount), count: h.count })).sort((a, b) => b.amount - a.amount);
    return {
      year: { id: year._id.toString(), name: year.name } as { id: string; name: string } | null,
      items: items.map(expenseDto),
      total,
      page: q.page,
      hasMore: q.page * EXPENSES_PER_PAGE < total,
      spent: round(heads.reduce((s, h) => s + h.amount, 0)),
      count: heads.reduce((s, h) => s + h.count, 0),
      byHead: heads,
    };
  }

  // ---- vendors --------------------------------------------------------------------------------------------------------------------------
  static async vendors(tenantId: string, show: "active" | "inactive" | "all" = "active") {
    const filter: Record<string, unknown> = { tenantId: asId(tenantId) };
    if (show !== "all") filter.active = show === "active";
    const [list, spent] = await Promise.all([
      Vendor.find(filter).sort({ nameKey: 1 }).lean<IVendor[]>(),
      Expense.aggregate<{ _id: Types.ObjectId; amount: number; count: number }>([{ $match: { tenantId: asId(tenantId), vendorId: { $ne: null }, cancelled: null } }, { $group: { _id: "$vendorId", amount: { $sum: "$amount" }, count: { $sum: 1 } } }]),
    ]);
    const of = new Map(spent.map((s) => [s._id.toString(), s]));
    return { items: list.map((v) => ({ ...vendorDto(v), paid: round(of.get(v._id.toString())?.amount ?? 0), bills: of.get(v._id.toString())?.count ?? 0 })) };
  }

  static async addVendor(tenantId: string, userId: string, input: VendorInput) {
    const school = asId(tenantId);
    const taken = await Vendor.exists({ tenantId: school, nameKey: input.name.toLowerCase() });
    if (taken) throw ApiError.conflict("A vendor with this name is already there", "VENDOR_EXISTS", [{ path: "name", message: "A vendor with this name is already there" }]);
    const made = await Vendor.create({ tenantId: school, name: input.name, nameKey: input.name.toLowerCase(), mobile: input.mobile ?? null, address: input.address ?? null, gstin: input.gstin ?? null, note: input.note ?? null, createdBy: await personOf(userId) });
    return vendorDto(made.toObject<IVendor>());
  }

  static async changeVendor(tenantId: string, id: string, input: VendorInput) {
    const school = asId(tenantId);
    const clash = await Vendor.exists({ tenantId: school, nameKey: input.name.toLowerCase(), _id: { $ne: asId(id) } });
    if (clash) throw ApiError.conflict("A vendor with this name is already there", "VENDOR_EXISTS", [{ path: "name", message: "A vendor with this name is already there" }]);
    const done = await Vendor.findOneAndUpdate({ tenantId: school, _id: id }, { $set: { name: input.name, nameKey: input.name.toLowerCase(), mobile: input.mobile ?? null, address: input.address ?? null, gstin: input.gstin ?? null, note: input.note ?? null } }, { new: true }).lean<IVendor>();
    if (!done) throw VENDOR_NOT_FOUND();
    return vendorDto(done);
  }

  static async setVendorActive(tenantId: string, id: string, active: boolean) {
    const done = await Vendor.findOneAndUpdate({ tenantId: asId(tenantId), _id: id }, { $set: { active } }, { new: true }).lean<IVendor>();
    if (!done) throw VENDOR_NOT_FOUND();
    return vendorDto(done);
  }

  static async vendorExists(tenantId: string, id: string) {
    if (!(await Vendor.exists({ tenantId: asId(tenantId), _id: id }))) throw VENDOR_NOT_FOUND();
  }
  static async expenseExists(tenantId: string, id: string) {
    if (!(await Expense.exists({ tenantId: asId(tenantId), _id: id }))) throw EXPENSE_NOT_FOUND();
  }
}
