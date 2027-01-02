import type { ArrangementDay, AwayStatus, ListSheet, PayPerson, Rider, RouteRiders, SheetGroup, TransportRoute } from "../../types";
import { formatDay } from "../academicYear";
import { longDay, monthTitle } from "../calendar";
import { clock12 } from "../clock";
import { countWords, rupees } from "../fees";

const AWAY: Record<AwayStatus, string> = { absent: "Absent", leave: "On leave", arrived: "Came later", not_in: "Not checked in" };

/**
 * Who is away on a day and who takes their periods, for the staff room's notice board. A teacher who has only not checked in yet is on it once
 * somebody was put in their place: until then they may just be late.
 */
export function arrangementSheet(day: ArrangementDay): ListSheet {
  const away = day.away.filter((a) => a.status !== "not_in" || a.lessons.some((l) => l.substitute) || (a.attendance ?? []).some((u) => u.cover));
  return {
    title: "Arrangement of periods",
    lines: [`${longDay(day.date)} · ${countWords(away.length, "teacher")} away`],
    columns: [{ label: "Period", align: "center" }, { label: "Time", whole: true }, { label: "Class" }, { label: "Subject" }, { label: "Taken by", bold: true }],
    groups: away.map((a): SheetGroup => {
      const rows = [
        ...a.lessons.map((l) => [
          l.period,
          `${clock12(l.start)} to ${clock12(l.end)}`,
          l.label,
          l.subjectName,
          l.taken?.length ? l.taken.map((t) => `${t.name} (${t.minutes} min)`).join(", ") : (l.substitute?.name ?? "Nobody yet"),
        ]),
        ...(a.attendance ?? []).map((u) => ["", "", u.label, "Student attendance", u.cover?.name ?? "Nobody yet"]),
      ];
      return { title: `${a.teacher.name} · ${AWAY[a.status]}`, rows: rows.length > 0 ? rows : [["", "", "No periods this day", "", ""]] };
    }),
  };
}

/** The salaries of a month: what each person gets, what was given and when, and what is left. */
export function salarySheet(people: PayPerson[], month: string, about: string[], today: string): ListSheet {
  const line = (p: PayPerson) => {
    const gross = p.salary?.gross ?? null;
    const left = p.paid ? p.paid.left : p.canPay && gross !== null ? gross : null;
    return { p, gross, paid: p.paid?.amount ?? 0, left };
  };
  const all = people.map(line);
  const sum = (of: (x: (typeof all)[number]) => number | null) => rupees(all.reduce((t, x) => t + Math.round((of(x) ?? 0) * 100), 0) / 100);
  const row = ({ p, gross, paid, left }: (typeof all)[number]) => [p.name, p.post, p.employeeCode, gross === null ? "Not set" : rupees(gross), p.paid ? rupees(paid) : null, left === null ? null : rupees(left), p.paid ? formatDay(p.paid.on) : null];
  const parts = [
    { title: "Teachers", of: all.filter((x) => x.p.type === "teacher") },
    { title: "Staff", of: all.filter((x) => x.p.type === "staff") },
  ].filter((g) => g.of.length > 0);
  return {
    title: `Salary, ${monthTitle(month)}`,
    lines: [...about, `As on ${formatDay(today)}`],
    columns: [
      { label: "Name", bold: true },
      { label: "Post" },
      { label: "Code", whole: true },
      { label: "Salary a month", align: "right", whole: true },
      { label: "Paid", align: "right", whole: true },
      { label: "Left to pay", align: "right", whole: true, bold: true },
      { label: "Paid on", whole: true },
    ],
    groups: parts.map((g) => ({ title: parts.length > 1 ? `${g.title} · ${g.of.length}` : undefined, rows: g.of.map(row) })),
    total: ["Total", "", "", sum((x) => x.gross), sum((x) => x.paid), sum((x) => x.left), ""],
  };
}

/** The children of a bus, stop by stop in the order it goes, with whom to call; for the driver and the attendant. */
export function ridersSheet(route: TransportRoute, { items }: RouteRiders): ListSheet {
  const same = (a: string, b: string) => a.trim().toLowerCase().replace(/\s+/g, " ") === b.trim().toLowerCase().replace(/\s+/g, " ");
  const row = (r: Rider) => [r.name, r.classLabel, r.admissionNumber, r.parent?.name ?? null, r.parent?.mobile ?? null];
  const at = (stop: string) => items.filter((r) => r.stopKnown && r.stopName && same(r.stopName, stop));
  const placed = new Set(route.stops.flatMap((s) => at(s.name).map((r) => r.studentId)));
  const rest = items.filter((r) => !placed.has(r.studentId));
  const driver = route.cover ?? route.driver;
  return {
    title: `Students on ${route.name}`,
    lines: [
      [route.vehicle ? `Bus ${route.vehicle.number} (${route.vehicle.registrationNumber})` : null, countWords(items.length, "student")].filter(Boolean).join(" · "),
      ...[[driver ? `Driver: ${driver.name}, ${driver.mobile}` : null, route.attendant ? `Attendant: ${route.attendant.name}, ${route.attendant.mobile}` : null].filter(Boolean).join(" · ")].filter(Boolean),
    ],
    columns: [{ label: "Student", bold: true }, { label: "Class" }, { label: "Admission no.", whole: true }, { label: "Parent" }, { label: "Mobile", whole: true }],
    groups: [
      ...route.stops.flatMap((s, i): SheetGroup[] => {
        const here = at(s.name);
        const times = [s.pickupTime && `pickup ${clock12(s.pickupTime)}`, s.dropTime && `drop ${clock12(s.dropTime)}`].filter(Boolean);
        return here.length > 0 ? [{ title: [`${i + 1}. ${s.name}`, ...times, countWords(here.length, "student")].join(" · "), rows: here.map(row) }] : [];
      }),
      // A stop that was renamed or taken off the route since, and the children who were given none.
      ...[
        { title: "Stop not on the route now", of: rest.filter((r) => r.stopName) },
        { title: "No stop given", of: rest.filter((r) => !r.stopName) },
      ].flatMap((g): SheetGroup[] => (g.of.length > 0 ? [{ title: `${g.title} · ${countWords(g.of.length, "student")}`, rows: g.of.map(row) }] : [])),
    ],
  };
}
