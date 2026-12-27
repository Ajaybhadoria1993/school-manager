import { PLAN_TYPES } from "../../constants/fees";
import type { ClassFees, FeeSection, StudentType } from "../../types";
import { formatDay } from "../../utils/academicYear";
import { amountFor, ordinal, rupees } from "../../utils/fees";

const CELL = { border: "1px solid #999", padding: "4px 8px", textAlign: "left" as const };
const RIGHT = { ...CELL, textAlign: "right" as const };

function Table({ title, rows }: { title: string; rows: [string, string, string?][] }) {
  if (rows.length === 0) return null;
  return (
    <>
      <h3 style={{ margin: "12px 0 4px", fontSize: 14 }}>{title}</h3>
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
        <tbody>
          {rows.map(([a, b, c], n) => (
            <tr key={n}>
              <td style={CELL}>{a}</td>
              {c !== undefined && <td style={CELL}>{c}</td>}
              <td style={RIGHT}>{b}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

/** One class's fee structure on paper, section by section as the school wrote them: what one kind of student pays. */
function ClassSheet({ klass, sections, who }: { klass: ClassFees; sections: FeeSection[]; who: StudentType }) {
  const old = who === "old";
  const yearly = old ? klass.totals.oldYearly : klass.totals.yearly;
  return (
    <section className="print-page" style={{ fontFamily: "sans-serif" }}>
      <h2 style={{ margin: "8px 0", fontSize: 18 }}>{klass.name}</h2>
      {sections.map((s, n) => {
        const title = `${n + 1}. ${s.name}`;
        if (s.kind === "plan") {
          if (!klass.plan || yearly === 0) return null;
          const way = PLAN_TYPES.find((t) => t.value === klass.plan?.type)?.label;
          return (
            <div key={s.id}>
              <Table
                title={`${title}: ${way}`}
                rows={klass.plan.instalments.map((i, k): [string, string, string] => [klass.plan?.type === "anytime" ? "Any time" : ordinal(k + 1), rupees(old ? i.oldAmount : i.amount), klass.plan?.type === "anytime" ? `Till ${formatDay(i.dueDate)}` : formatDay(i.dueDate)])}
              />
              {klass.fullPay && <p style={{ fontSize: 12 }}>{`Pay all at once by ${formatDay(klass.fullPay.lastDay)}: ${klass.fullPay.percent}% off = ${rupees(old ? klass.fullPay.oldYearly : klass.fullPay.yearly)}`}</p>}
            </div>
          );
        }
        // Only what these students pay.
        const fees = klass.items.filter((i) => i.sectionId === s.id && amountFor(i, who) > 0);
        const rows = fees.map((i): [string, string, string?] => [
          `${i.name}${i.optional ? " (only if wanted)" : ""}${i.refundable ? " (returned)" : ""}`,
          rupees(amountFor(i, who)),
          ...(s.kind === "separate" ? [i.dueDate ? formatDay(i.dueDate) : ""] : []),
        ] as [string, string, string?]);
        if (s.kind === "yearly" && fees.length > 0) rows.push(["Total", rupees(fees.reduce((t, i) => t + amountFor(i, who), 0))]);
        return <Table key={s.id} title={title} rows={rows} />;
      })}
      <p style={{ marginTop: 12, fontSize: 13, fontWeight: 700 }}>{`${old ? "Old" : "New"} student: ${rupees(old ? klass.totals.existingStudent : klass.totals.newStudent)}`}</p>
    </section>
  );
}

/** What Download PDF prints: the class chosen, or every class that has fees, for the tab's students. The browser's print window saves it as a PDF. */
export function FeePrint({ year, sections, classes, who }: { year: string; sections: FeeSection[]; classes: ClassFees[]; who: StudentType }) {
  return (
    <div style={{ color: "black", fontFamily: "sans-serif" }}>
      <h1 style={{ fontSize: 20, margin: 0 }}>{`Fee structure ${year} · ${who === "old" ? "Old" : "New"} students`}</h1>
      {classes.map((c) => (
        <ClassSheet key={c.id} klass={c} sections={sections} who={who} />
      ))}
    </div>
  );
}
