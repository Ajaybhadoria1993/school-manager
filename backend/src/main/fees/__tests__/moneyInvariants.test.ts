import { describe, expect, it } from "vitest";
import { allocate, discountShares, figure, leftoverOf, moneyOf, placeAdvance, planLines, purseOf, sortLines, type Discount, type Line, type LineKind, type Receipt } from "../services/accountCalc";

/**
 * Not one rupee may go astray (2026-12-07, owner: "paison ko le kar 1 rupee ka bhi idhar udhar nahi hona chahiye"). Thousands of made-up
 * students, each with its own fees, discount, payments (whole, part, odd paise) and cancelled receipts, are worked through the same sums the
 * server uses; after every step the books must still add up to the paisa. The seed is fixed, so a failure is the same failure every run.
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
const sumP = (values: number[]) => values.reduce((s, v) => s + P(v), 0);
const isPaise = (rupees: number) => Math.abs(rupees * 100 - Math.round(rupees * 100)) < 1e-6;

type Payment = { status: "valid" | "cancelled"; amount: number; allocations: { lineId: string; amount: number; off: number }[] };

function student(rand: () => number) {
  const int = (lo: number, hi: number) => lo + Math.floor(rand() * (hi - lo + 1));
  // Mostly whole rupees, sometimes paise, as schools write them.
  const money = (lo: number, hi: number) => (rand() < 0.2 ? int(lo * 100, hi * 100) / 100 : int(lo, hi));
  const day = (month: number, d = 10) => `${month >= 13 ? 2027 : 2026}-${String(((month - 1) % 12) + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  const lines: Line[] = [];
  let n = 0;
  const add = (kind: LineKind, name: string, dueDate: string, amount: number) => lines.push({ id: `l${++n}`, kind, itemId: null, name, dueDate, amount, optional: false, since: "2026-04-01" });
  for (let i = int(0, 2); i > 0; i--) add("admission", `Admission ${i}`, "2026-04-01", money(100, 9000));
  const count = [1, 2, 3, 4, 6, 12][int(0, 5)];
  for (let i = 0; i < count; i++) add("yearly", `Instalment ${i + 1} of ${count}`, day(4 + Math.floor((12 / count) * i)), money(1, 20000));
  for (let i = int(0, 3); i > 0; i--) add("separate", `Separate ${i}`, day(int(4, 15), int(1, 28)), money(1, 5000));
  if (rand() < 0.3) add("own", "Own fee", day(int(4, 15), 15), money(1, 3000));
  return { lines: sortLines(lines), int, money };
}

const pickDiscount = (rand: () => number, lines: Line[], left: number): Discount | null => {
  const r = rand();
  if (r < 0.3) return null;
  const yearly = lines.filter((l) => l.kind === "yearly");
  const base = (yearly.length ? yearly : lines).reduce((s, l) => s + l.amount, 0);
  if (r < 0.6) return { mode: "amount", value: Math.max(1, Math.round(rand() * base)) };
  const percent = Math.max(1, Math.round(rand() * 100));
  return rand() < 0.5 ? { mode: "percent", value: percent, on: "total" } : { mode: "percent", value: percent, on: "left", of: left };
};

/** Every rule the books must keep, on one picture of the account. */
function checkBooks(lines: Line[], payments: Payment[], discount: Discount | null) {
  const money = moneyOf(payments);
  const f = figure(lines, money, discount, "2026-11-28", "2026-04-01");
  const valid = payments.filter((p) => p.status === "valid");
  // 1. What the receipts say is paid is exactly what the fees say is paid.
  expect(P(f.totals.paid)).toBe(sumP(valid.map((p) => p.amount)));
  // 2. Each receipt's parts add up to the receipt.
  for (const p of valid) expect(sumP(p.allocations.map((a) => a.amount))).toBe(P(p.amount));
  for (const v of f.lines) {
    // 3. No fee is paid beyond what it asks, nothing is below zero, everything is whole paise.
    expect(P(v.paid)).toBeLessThanOrEqual(P(v.net));
    expect(v.due).toBeGreaterThanOrEqual(0);
    expect(v.discount).toBeGreaterThanOrEqual(0);
    expect(P(v.net) + P(v.discount) + P(v.off)).toBe(P(v.amount));
    expect(P(v.due)).toBe(P(v.net) - P(v.paid));
    for (const x of [v.amount, v.discount, v.net, v.paid, v.due]) expect(isPaise(x)).toBe(true);
  }
  // 4. The totals are the sum of the fees: fees asked = what is to be paid + discount; still to pay = to be paid - paid.
  expect(P(f.totals.total) + P(f.totals.discount)).toBe(sumP(lines.map((l) => l.amount)));
  expect(P(f.totals.due)).toBe(P(f.totals.total) - P(f.totals.paid));
  expect(P(f.totals.dueNow)).toBeLessThanOrEqual(P(f.totals.due));
  // 5. A discount never falls on money already paid, and never exceeds what it was given as.
  if (discount) {
    const yearly = lines.filter((l) => l.kind === "yearly");
    const base = (yearly.length ? yearly : lines).reduce((s, l) => s + P(l.amount), 0);
    const whole = discount.on === "left" && discount.of != null ? P(discount.of) : base;
    const asked = discount.mode === "percent" ? Math.round((whole / 100) * discount.value / 100) * 100 : P(discount.value);
    expect(P(f.totals.discount)).toBeLessThanOrEqual(asked);
  }
  return f;
}

// Thousands of students per test: slower than the 20 s of one ordinary test when every file runs at once.
describe("the books always add up (2026-12-07, owner)", { timeout: 120_000 }, () => {
  it("through payments of every size, part payments and cancelled receipts, with and without a discount", () => {
    for (let seed = 1; seed <= 2500; seed++) {
      const rand = prng(seed);
      const { lines, int, money } = student(rand);
      const payments: Payment[] = [];
      let discount = pickDiscount(rand, lines, 0);
      if (discount?.on === "left") discount = { ...discount, of: lines.filter((l) => l.kind === "yearly").reduce((s, l) => s + l.amount, 0) };
      for (let step = int(1, 12); step > 0; step--) {
        const before = checkBooks(lines, payments, discount);
        const r = rand();
        if (r < 0.75 && before.totals.due > 0) {
          // A payment: all of it, what is due now, or any part, sometimes with paise.
          const choices = [before.totals.due, before.totals.dueNow, Math.min(before.totals.due, money(1, 25000)), Math.min(before.totals.due, 0.01)].filter((a) => a > 0);
          const amount = choices[int(0, choices.length - 1)];
          const allocations = allocate(before.lines, amount);
          payments.push({ status: "valid", amount, allocations });
          const after = checkBooks(lines, payments, discount);
          // Paying never changes the discount, never reopens a fee that was paid, and takes exactly the amount off what is due.
          expect(P(after.totals.discount), `seed ${seed}`).toBe(P(before.totals.discount));
          expect(P(after.totals.due)).toBe(P(before.totals.due) - P(amount));
          for (const v of before.lines.filter((x) => x.status === "paid")) expect(after.lines.find((x) => x.id === v.id)!.status, `seed ${seed} ${v.name}`).toBe("paid");
          for (const v of before.lines) expect(P(after.lines.find((x) => x.id === v.id)!.discount), `seed ${seed} ${v.name} discount moved`).toBe(P(v.discount));
        } else if (r < 0.9 && payments.some((p) => p.status === "valid")) {
          // A receipt cancelled: its money is due again, to the paisa.
          const valid = payments.filter((p) => p.status === "valid");
          const gone = valid[int(0, valid.length - 1)];
          gone.status = "cancelled";
          const after = checkBooks(lines, payments, discount);
          expect(P(after.totals.paid)).toBe(P(before.totals.paid) - P(gone.amount));
        } else {
          discount = pickDiscount(rand, lines, before.lines.filter((l) => l.kind === "yearly").reduce((s, l) => s + l.due + l.discount, 0));
          checkBooks(lines, payments, discount);
        }
      }
    }
  });

  it("a discount spread over the instalments adds up exactly to what was given, to the paisa", () => {
    for (let seed = 1; seed <= 2000; seed++) {
      const rand = prng(seed * 7919);
      const { lines } = student(rand);
      const discount = pickDiscount(rand, lines, 0) ?? { mode: "amount", value: 1 };
      if (discount.on === "left") discount.of = lines.filter((l) => l.kind === "yearly").reduce((s, l) => s + l.amount, 0);
      const shares = discountShares(lines, new Map(), discount);
      const yearly = lines.filter((l) => l.kind === "yearly");
      const base = yearly.length ? yearly : lines;
      const whole = discount.on === "left" && discount.of != null ? P(discount.of) : sumP(base.map((l) => l.amount));
      const asked = discount.mode === "percent" ? Math.round((whole / 100) * discount.value / 100) * 100 : P(discount.value);
      expect(sumP([...shares.values()]), `seed ${seed}`).toBe(Math.min(asked, sumP(base.map((l) => l.amount))));
      for (const l of base) expect(P(shares.get(l.id) ?? 0)).toBeLessThanOrEqual(P(l.amount));
    }
  });

  it("changing how the yearly fee is paid never changes what the student owes or what is paid", () => {
    for (let seed = 1; seed <= 1500; seed++) {
      const rand = prng(seed * 104729);
      const { lines, int, money } = student(rand);
      const payments: Payment[] = [];
      const first = checkBooks(lines, payments, null);
      if (first.totals.due > 0) payments.push({ status: "valid", amount: Math.min(first.totals.due, money(1, 30000)), allocations: [] });
      payments[0] && (payments[0].allocations = allocate(first.lines, payments[0].amount));
      const before = checkBooks(lines, payments, null);
      const money2 = moneyOf(payments);
      const yearly = lines.filter((l) => l.kind === "yearly");
      // A part paid keeps only what is paid on it (2026-12-27): its rest is placed again too.
      const kept = yearly.filter((l) => (money2.get(l.id)?.paid ?? 0) > 0);
      const rest = sumP(yearly.map((l) => l.amount)) - sumP(kept.map((l) => Math.min(l.amount, money2.get(l.id)!.paid)));
      if (rest <= 0) continue;
      // Any number of new instalments, the rest split with odd paise.
      const count = int(1, 6);
      const parts = Array.from({ length: count }, (_, i) => (i < count - 1 ? Math.floor(rest / count) : rest - Math.floor(rest / count) * (count - 1)));
      if (parts.some((p) => p <= 0)) continue;
      const rows = parts.map((p, i) => ({ dueDate: `2026-${String(5 + i).padStart(2, "0")}-2${i}`, amount: p / 100 }));
      let k = 0;
      const made = planLines(lines, money2, rows, "2026-11-28", () => `new${++k}`);
      expect(made.problems, `seed ${seed}`).toEqual([]);
      const after = checkBooks(made.lines, payments, null);
      expect(P(after.totals.total)).toBe(P(before.totals.total));
      expect(P(after.totals.paid)).toBe(P(before.totals.paid));
      expect(P(after.totals.due)).toBe(P(before.totals.due));
    }
  });

  it("money over what is owed is kept as advance, and goes on later fees to the paisa, never twice and never more than is left of it", () => {
    for (let seed = 1; seed <= 2000; seed++) {
      const rand = prng(seed * 6151);
      const { lines, int, money } = student(rand);
      const receipts: Receipt[] = [];
      const given: { amount: number; fromAdvance: number; status: "valid" | "cancelled" }[] = [];
      const books = () => {
        const f = figure(lines, moneyOf(receipts), null, "2026-11-28", "2026-04-01");
        const purse = purseOf(receipts, given);
        // Received = on fees + advance + given back from the advance; every receipt's leftover is zero or more.
        expect(P(purse.received), `seed ${seed}`).toBe(P(purse.onFees) + P(purse.advance) + given.filter((g) => g.status === "valid").reduce((x, g) => x + P(g.fromAdvance), 0));
        expect(P(purse.onFees)).toBe(P(f.totals.paid));
        expect(purse.advance).toBeGreaterThanOrEqual(0);
        for (const r of receipts) expect(leftoverOf(r)).toBeGreaterThanOrEqual(0);
        for (const v of f.lines) expect(P(v.paid)).toBeLessThanOrEqual(P(v.net));
        return { f, purse };
      };
      for (let step = int(2, 10); step > 0; step--) {
        const { f, purse } = books();
        const r = rand();
        if (r < 0.45) {
          // A payment, sometimes more than is owed.
          const amount = f.totals.due + (rand() < 0.5 ? money(1, 5000) : 0) || money(1, 5000);
          receipts.push({ id: `r${receipts.length}`, amount, status: "valid", pending: false, allocations: allocate(f.lines, amount) });
        } else if (r < 0.7) {
          // A new fee comes.
          lines.push({ id: `n${seed}-${step}`, kind: "own", itemId: null, name: "New fee", dueDate: "2026-12-15", amount: money(1, 8000), optional: false, since: "2026-11-28" });
        } else if (r < 0.85 && purse.received - purse.refunded > 0) {
          // Money given back: from the advance first.
          const amount = Math.min(purse.received - purse.refunded, money(1, 3000));
          given.push({ amount, fromAdvance: Math.min(amount, purse.advance), status: "valid" });
        } else if (receipts.some((x) => x.status === "valid")) {
          const gone = receipts.filter((x) => x.status === "valid")[0];
          gone.status = "cancelled";
          const after = purseOf(receipts, given);
          if (after.advance < 0 || after.refunded > after.received) gone.status = "valid"; // the server refuses this cancel
        }
        // The advance goes on what is unpaid (what the server does before every save).
        const now = books();
        const placed = placeAdvance(now.f.lines, receipts, now.purse.advance);
        const total = [...placed.values()].flat().reduce((x, a) => x + P(a.amount), 0);
        expect(total, `seed ${seed}`).toBe(Math.min(P(now.purse.advance), P(now.f.totals.due)));
        for (const [id, rows] of placed) {
          const receipt = receipts.find((x) => x.id === id)!;
          expect(rows.reduce((x, a) => x + P(a.amount), 0)).toBeLessThanOrEqual(P(leftoverOf(receipt)));
          receipts[receipts.indexOf(receipt)] = { ...receipt, allocations: [...receipt.allocations, ...rows] };
        }
        const settled = books();
        expect(settled.purse.advance === 0 || settled.f.totals.due === 0, `seed ${seed}: advance and due both left`).toBe(true);
      }
    }
  });
});
