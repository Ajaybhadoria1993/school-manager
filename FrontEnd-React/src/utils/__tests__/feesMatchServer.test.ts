import { describe, expect, it } from "vitest";
// The server's own sums (pure functions, no database): what the page shows before saving must be what the server will do, to the paisa.
import { allocate, discountShares, figure, moneyOf, sortLines, type Discount, type Line, type LineKind } from "../../../../backend/src/main/fees/services/accountCalc";
import { discountPlan, dueNowLines, whereMoneyGoes } from "../fees";

/**
 * The fee pages work out three things in the browser before anything is saved (2026-12-07, owner: not one rupee astray): where a payment
 * goes (`whereMoneyGoes`), what a discount does to each instalment (`discountPlan`), and how much a row's own Collect fee starts with. Each is
 * checked here against the server's sums on thousands of made-up students.
 */
function prng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const P = (rupees: number) => Math.round(rupees * 100);

function makeStudent(rand: () => number) {
  const int = (lo: number, hi: number) => lo + Math.floor(rand() * (hi - lo + 1));
  const money = (lo: number, hi: number) => (rand() < 0.2 ? int(lo * 100, hi * 100) / 100 : int(lo, hi));
  const lines: Line[] = [];
  let n = 0;
  const add = (kind: LineKind, name: string, dueDate: string, amount: number) => lines.push({ id: `l${++n}`, kind, itemId: null, name, dueDate, amount, optional: false, since: "2026-04-01" });
  for (let i = int(0, 2); i > 0; i--) add("admission", `Admission ${i}`, "2026-06-01", money(100, 9000));
  const count = [1, 2, 3, 4, 6, 12][int(0, 5)];
  for (let i = 0; i < count; i++) add("yearly", `Instalment ${i + 1} of ${count}`, `2026-${String(4 + i).padStart(2, "0")}-10`.replace("2026-13", "2027-01").replace("2026-14", "2027-02").replace("2026-15", "2027-03"), money(1, 20000));
  for (let i = int(0, 3); i > 0; i--) add("separate", `Separate ${i}`, `2026-${String(int(4, 12)).padStart(2, "0")}-${String(int(1, 28)).padStart(2, "0")}`, money(1, 5000));
  // Some money already paid, oldest first, as the server takes it.
  const payments: { status: "valid"; amount: number; allocations: { lineId: string; amount: number; off: number }[] }[] = [];
  const sorted = sortLines(lines);
  const start = figure(sorted, new Map(), null, "2026-11-28", "2026-04-01");
  if (rand() < 0.7 && start.totals.total > 0) {
    const amount = Math.min(start.totals.total, money(1, 40000));
    payments.push({ status: "valid", amount, allocations: allocate(start.lines, amount) });
  }
  return { lines: sorted, money: moneyOf(payments), int, moneyOf: money };
}

describe("the fee pages say what the server will do (2026-12-07, owner)", { timeout: 120_000 }, () => {
  it("a discount's preview is the server's discount, instalment by instalment", () => {
    for (let seed = 1; seed <= 2000; seed++) {
      const rand = prng(seed);
      const { lines, money, int } = makeStudent(rand);
      const views = figure(lines, money, null, "2026-11-28", "2026-04-01").lines;
      const mode = rand() < 0.5 ? "percent" : "amount";
      const on = rand() < 0.5 ? "left" : "total";
      const yearly = views.filter((v) => v.kind === "yearly");
      const left = (yearly.length ? yearly : views).reduce((s, v) => s + P(v.amount) - P(v.paid) - P(v.off), 0) / 100;
      const value = mode === "percent" ? int(1, 100) : int(1, 30000);
      const shown = discountPlan(views, { mode, value, on });
      const server: Discount = { mode, value, on: mode === "percent" ? on : "total", of: mode === "percent" && on === "left" ? left : null };
      const shares = discountShares(lines, money, server);
      expect(P(shown.off), `seed ${seed}`).toBe([...shares.values()].reduce((s, v) => s + P(v), 0));
      for (const row of shown.rows) expect(P(row.off), `seed ${seed} ${row.name}`).toBe(P(shares.get(row.id) ?? 0));
      // And once saved, what is left to pay is what the preview said.
      const after = figure(lines, money, server, "2026-11-28", "2026-04-01");
      const yearlyDue = after.lines.filter((v) => (yearly.length ? v.kind === "yearly" : true)).reduce((s, v) => s + P(v.due), 0);
      expect(yearlyDue, `seed ${seed}`).toBe(P(shown.after));
    }
  });

  it("where a payment goes, before it is saved, is where the server puts it", () => {
    for (let seed = 1; seed <= 2000; seed++) {
      const rand = prng(seed * 31);
      const { lines, money, moneyOf: amountOf } = makeStudent(rand);
      const f = figure(lines, money, null, "2026-11-28", "2026-04-01");
      if (f.totals.due <= 0) continue;
      const amount = Math.min(f.totals.due, amountOf(1, 30000));
      const shown = whereMoneyGoes(f.lines, amount);
      const saved = allocate(f.lines, amount);
      expect(shown.map((r) => [r.id, P(r.amount)]), `seed ${seed}`).toEqual(saved.map((a) => [a.lineId, P(a.amount)]));
    }
  });

  it("a row's own Collect fee pays that row and every fee before it, and nothing after it", () => {
    for (let seed = 1; seed <= 1500; seed++) {
      const rand = prng(seed * 97);
      const { lines, money } = makeStudent(rand);
      const f = figure(lines, money, null, "2026-11-28", "2026-04-01");
      const owed = f.lines.filter((l) => l.due > 0);
      let upTo = 0;
      owed.forEach((row, i) => {
        upTo += P(row.due);
        const paid = new Set(allocate(f.lines, upTo / 100).map((a) => a.lineId));
        owed.forEach((other, j) => expect(paid.has(other.id), `seed ${seed}: ${row.name} pays ${other.name}?`).toBe(j <= i));
      });
      // "To pay now" is the fees due today or gone by.
      expect(dueNowLines(f.lines).reduce((s, l) => s + P(l.due), 0)).toBe(P(f.totals.dueNow));
    }
  });
});
