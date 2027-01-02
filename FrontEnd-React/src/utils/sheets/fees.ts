import type { ListSheet, SheetColumn, SheetGroup, SpecialFees, SpecialFeesStudent, StudentFeeList, StudentFeeRow } from "../../types";
import { formatDay } from "../academicYear";
import { duesTotal } from "../dues";
import { countWords, rupees } from "../fees";
import { ownThings } from "../specialFees";

const money = (label: string, bold = false): SheetColumn => ({ label, align: "right", whole: true, bold });
/** Added up in paise, so that no rupee is lost to rounding. */
const sum = (rows: readonly StudentFeeRow[], of: (r: StudentFeeRow) => number) => rows.reduce((t, r) => t + Math.round(of(r) * 100), 0) / 100;

/** The fees of every class, and the whole school in the last line (Accounts > Money overview). */
export function classFeesSheet({ classes, summary, year, today }: StudentFeeList): ListSheet {
  const all = duesTotal(classes);
  return {
    title: `Fees by class${year ? `, ${year.name}` : ""}`,
    lines: [`As on ${formatDay(today)}`],
    columns: [{ label: "Class", bold: true }, { label: "Students", align: "right" }, money("Total fee"), money("Paid"), money("Still to pay", true), money("Due now")],
    groups: [{ rows: classes.map((c) => [c.name, c.students, rupees(c.total), rupees(c.paid), rupees(c.due), rupees(c.dueNow)]) }],
    total: ["Total", all.students, rupees(all.total), rupees(all.paid), rupees(all.due), rupees(all.dueNow)],
    notes: summary.previousDue > 0 ? [`Still to pay from earlier years: ${rupees(summary.previousDue)} (not in the table)`] : [],
  };
}

/** The students of Fees > Student fees, class by class, each with the parent to call. `about` says what was chosen ("Class 5", "RTE students"). */
export function studentFeesSheet({ items, classes, year, today }: StudentFeeList, title: string, about: string[]): ListSheet {
  const rows = items ?? [];
  const nameOf = new Map(classes.map((c) => [c.id, c.name]));
  const parts = new Map<string, StudentFeeRow[]>();
  for (const r of rows) parts.set(r.classId, [...(parts.get(r.classId) ?? []), r]);
  // A class with sections says the section of each student.
  const sections = rows.some((r) => r.classLabel !== nameOf.get(r.classId));
  const earlier = rows.some((r) => r.previousDue > 0);
  const line = (r: StudentFeeRow) => [
    r.left ? `${r.name} (left)` : r.name,
    r.admissionNumber,
    ...(sections ? [r.classLabel] : []),
    r.guardian?.name ?? null,
    r.guardian?.mobile ?? null,
    rupees(r.total),
    rupees(r.paid),
    rupees(r.due),
    ...(earlier ? [r.previousDue > 0 ? rupees(r.previousDue) : null] : []),
    rupees(r.dueNow),
  ];
  return {
    title: `${title}${year ? `, ${year.name}` : ""}`,
    lines: [...about, `As on ${formatDay(today)} · ${countWords(rows.length, "student")}`],
    columns: [
      { label: "Student", bold: true },
      { label: "Admission no.", whole: true },
      ...(sections ? [{ label: "Class" }] : []),
      { label: "Parent" },
      { label: "Mobile", whole: true },
      money("Total fee"),
      money("Paid"),
      money("Still to pay"),
      ...(earlier ? [money("Earlier years")] : []),
      money("To pay now", true),
    ],
    groups: [...parts].map(([id, here]): SheetGroup => ({
      title: parts.size > 1 ? `${nameOf.get(id) ?? here[0].classLabel} · ${countWords(here.length, "student")} · ${rupees(sum(here, (r) => r.dueNow))} to pay now` : undefined,
      rows: here.map(line),
    })),
    total: [
      "Total",
      "",
      ...(sections ? [""] : []),
      "",
      "",
      rupees(sum(rows, (r) => r.total)),
      rupees(sum(rows, (r) => r.paid)),
      rupees(sum(rows, (r) => r.due)),
      ...(earlier ? [rupees(sum(rows, (r) => r.previousDue))] : []),
      rupees(sum(rows, (r) => r.dueNow)),
    ],
  };
}

/** Everyone who has special fees in the session now: given in it, kept from the last one, and still to be decided (those go on until then). */
export function specialFeesSheet({ year, items, decided, running = [] }: SpecialFees, today: string): ListSheet {
  const line = (x: SpecialFeesStudent) => [x.name, x.admissionNumber, x.classLabel, ownThings(x).join(", "), x.concession ? `${x.concession.reason}, by ${x.concession.by}` : null, rupees(x.total), x.classTotal === null ? null : rupees(x.classTotal)];
  const on = decided.filter((x) => x.state !== "stopped");
  const parts = [
    { title: "Given in this session", of: running },
    { title: "From the last session, kept", of: on },
    { title: "From the last session, not decided yet", of: items },
  ].filter((p) => p.of.length > 0);
  return {
    title: `Special fees and concessions${year ? `, ${year.name}` : ""}`,
    lines: [`As on ${formatDay(today)} · ${countWords(running.length + on.length + items.length, "student")}`],
    columns: [{ label: "Student", bold: true }, { label: "Admission no.", whole: true }, { label: "Class" }, { label: "Special fees" }, { label: "Reason" }, money("Pays", true), money("Class fees")],
    groups: parts.map((p) => ({ title: parts.length > 1 ? `${p.title} · ${countWords(p.of.length, "student")}` : undefined, rows: p.of.map(line) })),
  };
}
