import { Types } from "mongoose";
import { dayBook } from "../../accounts/services/reports.service";
import { dayDate } from "../../accounts/services/yearOf";
import { Expense } from "../../expenses/models/Expense";
import { Inquiry } from "../../inquiries/models/Inquiry";
import { TOP_HEADS } from "../constants";

const asId = (id: string | Types.ObjectId) => new Types.ObjectId(String(id));
const round = (n: number) => Math.round(n * 100) / 100;
const DAY_MS = 86_400_000;
const plusDays = (day: string, days: number) => new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
const spanOf = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS) + 1;
/** The first and last moment of some days in India: a talk or a new inquiry is a moment, not a day. */
const indiaBounds = (from: string, to: string) => ({ $gte: new Date(`${from}T00:00:00.000+05:30`), $lte: new Date(`${to}T23:59:59.999+05:30`) });

/** Which parts the caller may see: each is the permission of its own page. */
export interface OfficeAccess {
  money: boolean;
  inquiries: boolean;
}

type Totals = Awaited<ReturnType<typeof dayBook>>["totals"];

export interface OfficeDashboardDto {
  from: string;
  to: string;
  previous: { from: string; to: string };
  /** The day book of the days picked (the same sums as Accounts > Day book), and of the same number of days just before. */
  money: {
    totals: Totals;
    before: Totals;
    /** Everything that went out on those days, by head, most first: the expense heads, "Salaries" and "Fees given back"; past TOP_HEADS the rest is "Others". */
    spentOn: { head: string; amount: number }[];
  } | null;
  /**
   * The admission inquiries on the days picked, and on the days just before: `asked` counts the inquiries written (one family, one inquiry),
   * `admitted` the children of inquiries admitted (2026-12-30, the owner: counted as children, like New students beside it).
   */
  inquiries: { asked: number; askedBefore: number; admitted: number; admittedBefore: number } | null;
}

/**
 * The money and the front desk on the school's home page (2026-12-07). Every figure is about the days of the dashboard's filter only (owner,
 * the same day: "itni details nahi, kam, filter ke hisaab se hi data"), and comes from the same code as its own page (the Day book, Inquiries),
 * so the dashboard never says another number than the page it leads to. A part the caller may not see is null.
 */
export class OfficeDashboardService {
  static async summary(tenantId: string, may: OfficeAccess, from: string, to: string): Promise<OfficeDashboardDto> {
    const span = spanOf(from, to);
    const previous = { from: plusDays(from, -span), to: plusDays(from, -1) };
    const [money, inquiries] = await Promise.all([
      may.money ? OfficeDashboardService.money(tenantId, from, to, previous) : null,
      may.inquiries ? OfficeDashboardService.inquiries(tenantId, from, to, previous) : null,
    ]);
    return { from, to, previous, money, inquiries };
  }

  private static async money(tenantId: string, from: string, to: string, previous: { from: string; to: string }): Promise<NonNullable<OfficeDashboardDto["money"]>> {
    const [book, before, expenseHeads] = await Promise.all([
      dayBook(tenantId, from, to),
      dayBook(tenantId, previous.from, previous.to),
      // The same expenses as the day book counts (not cancelled, by the day of the expense), by head: read whole, never from a cut list.
      Expense.aggregate<{ _id: string; amount: number }>([
        { $match: { tenantId: asId(tenantId), date: { $gte: dayDate(from), $lte: dayDate(to) }, cancelled: null } },
        { $group: { _id: "$head", amount: { $sum: "$amount" } } },
      ]),
    ]);
    const heads = new Map<string, number>();
    // Every rupee that went out, so the lines add up to the total out: each expense head, the salaries, and the money given back.
    const put = (name: string, amount: number) => amount > 0 && heads.set(name, round((heads.get(name) ?? 0) + amount));
    for (const h of expenseHeads) put(h._id, h.amount);
    put("Salaries", book.totals.salary);
    put("Fees given back", book.totals.refunds);
    return { totals: book.totals, before: before.totals, spentOn: topWithRest([...heads].map(([head, amount]) => ({ head, amount }))) };
  }

  private static async inquiries(tenantId: string, from: string, to: string, previous: { from: string; to: string }): Promise<NonNullable<OfficeDashboardDto["inquiries"]>> {
    const school = asId(tenantId);
    // Admitted on those days: each child of an inquiry admitted then, so two of one family on one day are 2, as New students counts them.
    const admittedOn = async (a: string, b: string) => {
      const when = indiaBounds(a, b);
      const [row] = await Inquiry.aggregate<{ n: number }>([
        { $match: { tenantId: school, "children.admittedAt": when } },
        { $unwind: "$children" },
        { $match: { "children.admittedAt": when } },
        { $count: "n" },
      ]);
      return row?.n ?? 0;
    };
    const [asked, askedBefore, admitted, admittedBefore] = await Promise.all([
      Inquiry.countDocuments({ tenantId: school, createdAt: indiaBounds(from, to) }),
      Inquiry.countDocuments({ tenantId: school, createdAt: indiaBounds(previous.from, previous.to) }),
      admittedOn(from, to),
      admittedOn(previous.from, previous.to),
    ]);
    return { asked, askedBefore, admitted, admittedBefore };
  }
}

/** The biggest lines, most first, and the rest added into one "Others" line, so the list still adds up to the whole. */
function topWithRest(lines: { head: string; amount: number }[]) {
  const sorted = [...lines].sort((a, b) => b.amount - a.amount || a.head.localeCompare(b.head));
  if (sorted.length <= TOP_HEADS) return sorted;
  const rest = sorted.slice(TOP_HEADS - 1);
  return [...sorted.slice(0, TOP_HEADS - 1), { head: "Others", amount: round(rest.reduce((n, l) => n + l.amount, 0)) }];
}
