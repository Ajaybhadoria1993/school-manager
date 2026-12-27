import { useSearchParams } from "react-router";
import { Search } from "lucide-react";
import { useGetStructureQuery } from "../../redux/api/academicsApi";
import { useGetStudentsDayQuery } from "../../redux/api/attendanceApi";
import { useAddressSearch } from "../../hooks/useAddressSearch";
import { useYearView } from "../../hooks/useYearView";
import { todayInIndia } from "../../utils/students";
import { Card } from "../ui/Card";
import { DateRangeControl } from "../ui/DateRangeControl";
import { Input } from "../ui/Input";
import { PickCards, type PickCard } from "../ui/PickCards";
import { Skeleton } from "../ui/Skeleton";
import { StudentDayList } from "./StudentDayList";
import { StudentRangeSheet } from "./StudentRangeSheet";
import { isSunday } from "./marks";
import type { StudentsDay } from "../../types";

/**
 * Taken (`done`) or not (`due`), by class id and by "class:section": a class is done only when every section of it that has children took the
 * day. Nothing on a day without school (a holiday, or a Sunday nobody took), and nothing for a class or section with no child.
 */
function cardTones(day: StudentsDay | undefined): Map<string, "done" | "due"> {
  const out = new Map<string, "done" | "due">();
  if (!day || day.holiday || (day.summary.taken === 0 && isSunday(day.date))) return out;
  for (const g of day.groups) {
    if (g.total === 0) continue;
    const tone = g.saved ? "done" : "due";
    if (g.sectionId) out.set(`${g.classId}:${g.sectionId}`, tone);
    if (out.get(g.classId) !== "due") out.set(g.classId, tone);
  }
  return out;
}

/**
 * Student attendance for the school (Attendance > Student): ONE day of EVERY class (2026-11-22, asked for: "saari class ke saare students dikhe,
 * class upar, niche bacche; search karun to har class ke bacche aa jayen; filter se ek class"). ONE line of controls, every one the height of a
 * box: the days (the Teacher page's line since 2026-12-26: Today, This Week, This Month, This Year, Custom), and the search for a child (no
 * Register button since 2026-12-26). One day is the day of every class; more days are the register of the class picked (`StudentRangeSheet`). Under it the classes as cards (2026-12-26, they were
 * a dropdown): All classes to start with, a Taken or Not taken tag on each class for the day; a class of two or more sections gets a row of
 * section cards (All sections or one). Under it `StudentDayList`: each class a card with its children, the summary at the side.
 *
 * The search is the SERVER's: the box waits until the typing stops (300 ms), then the day is asked for again with the words, and only the classes
 * with a child found come back. It stays through the days (one child, day after day) and when a class is picked (that class's children with the
 * words). What is picked is kept in the address (`date`, `class`, `section`, `q`), so an old link to a class still opens that class.
 */
export function StudentDayAttendance() {
  const [params, setParams] = useSearchParams();
  const structure = useGetStructureQuery();
  const classes = structure.data?.data.classes ?? [];
  const today = todayInIndia();
  const { viewing } = useYearView();
  // A year that is over is open: today is not in it, so the page opens on its last day.
  const start = viewing && viewing.endDate < today ? viewing.endDate : today;
  // The days, like the Teacher page (2026-12-26, the owner): Today, This Week, This Month, This Year or any days. An older link's `date` is that one day.
  const old = params.get("date");
  // While a year that is over is open, the days stay inside it (an arrow past its last day stays on that day).
  const inYear = (day: string) => (viewing ? (day > viewing.endDate ? viewing.endDate : day < viewing.startDate ? viewing.startDate : day) : day);
  const range = { from: inYear(params.get("from") ?? old ?? start), to: inYear(params.get("to") ?? old ?? start) };
  // One day is the day of every class; more days are the register of the class picked.
  const oneDay = range.from === range.to;
  const date = range.from;
  // The class and the section of the address, when they are the school's (an old link to a class that is gone shows every class).
  const klass = classes.find((c) => c.id === params.get("class"));
  const sections = [...(klass?.sections ?? [])].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }));
  const section = sections.find((s) => s.id === params.get("section"));
  // The tag of each class and section card (2026-12-26, the owner): Taken when the day's attendance was taken, Not taken when not.
  // It is read from the day of every class, the very question the list asks with All classes and no search (one request, shared); a class
  // picked or a search asks it once more. A day without school (a holiday, a Sunday nobody took) and a class with no child have no colour.
  const everyClass = useGetStudentsDayQuery({ date, classId: "", sectionId: "", search: "" }, { skip: !oneDay || classes.length === 0 }).data?.data;
  const tones = cardTones(everyClass);
  const toneOf = (key: string): Pick<PickCard, "tone" | "status"> => {
    const tone = tones.get(key);
    return tone ? { tone, status: tone === "done" ? "Attendance taken" : "Attendance not taken" } : {};
  };

  function change(patch: Record<string, string>) {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        for (const [key, value] of Object.entries(patch)) {
          if (value === "") next.delete(key);
          else next.set(key, value);
        }
        return next;
      },
      { replace: true }
    );
  }

  // The search box: what is typed shows at once; the words go to the server only after the typing has stopped, and emptying the box is not
  // waited for (everyone is back at once). The address keeps the words that were asked for.
  const { text, setText, search } = useAddressSearch();

  if (structure.isLoading) return <Skeleton className="h-64 rounded-2xl" />;
  if (classes.length === 0) return <Card className="px-5 py-10 text-center text-sm text-foreground-muted">No class yet</Card>;

  return (
    <div className="space-y-4">
      {/* The "Not taken today" strip was taken away (2026-12-26, the owner): the class cards say Taken or Not taken instead. */}

      {/* One line: the search and the days. It wraps on a narrow screen. (The Register button was taken away on 2026-12-26: more days are the register here.) */}
      <div role="search" aria-label="Choose the day and the class" className="flex flex-wrap items-center gap-2.5">
        {/* The search first, the days on its right (2026-12-26, the owner). The search is of the day of every class; the register of more days
            has none, and the days keep their place at the right. */}
        {oneDay && (
          <div className="min-w-[14rem] flex-1">
            <Input aria-label="Search the children" icon={Search} placeholder="Search student" maxLength={60} value={text} onChange={(e) => setText(e.target.value)} />
          </div>
        )}
        <DateRangeControl range={range} noFuture onChange={(next) => change({ from: next.from, to: next.to, date: "" })} className={oneDay ? undefined : "ml-auto"} />
      </div>

      {/* The class, as cards under the line (2026-12-26, the owner: no dropdown); a class of two or more sections gets a row of its sections. */}
      <PickCards
        label="Class"
        value={klass?.id ?? ""}
        onChange={(id) => change({ class: id, section: "" })}
        cards={[
          { value: "", label: "All classes" },
          ...classes.map((c) => ({ value: c.id, label: c.name, ...toneOf(c.id) })),
        ]}
      />
      {sections.length > 1 && (
        <PickCards
          label="Section"
          size="sm"
          value={section?.id ?? ""}
          onChange={(id) => change({ section: id })}
          cards={[
            { value: "", label: "All sections" },
            ...sections.map((s) => ({ value: s.id, label: s.name, ...toneOf(`${s.classId}:${s.id}`) })),
          ]}
        />
      )}

      {oneDay ? (
        <StudentDayList date={date} classId={klass?.id ?? ""} sectionId={section?.id ?? ""} search={search} onClearSearch={() => setText("")} />
      ) : klass ? (
        <StudentRangeSheet classId={klass.id} sectionId={section?.id ?? "all"} range={range} />
      ) : (
        <Card className="px-5 py-10 text-center text-sm text-foreground-muted">Pick a class</Card>
      )}
    </div>
  );
}
