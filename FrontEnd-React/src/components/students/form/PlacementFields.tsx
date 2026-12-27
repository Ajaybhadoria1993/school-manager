import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { Check, CircleCheck, FolderTree, Hash, Plus, Users, Wand2 } from "lucide-react";
import { MAX_ROLL_DIGITS, MAX_ROLL_NUMBER } from "../../../constants/students";
import { RollNumberNote } from "./RollNumberNote";
import { fieldId, type StudentForm } from "../../../hooks/useStudentForm";
import { plural, sectionedName } from "../../../utils/academics";
import { classNumber, streamOf } from "../../../utils/classNumber";
import { cn } from "../../../utils/helpers";
import type { AcademicStructure, ClassItem, SectionItem, SectionLoad, StudentCapacity } from "../../../types";
import { Field } from "../../ui/Field";
import { Input } from "../../ui/Input";
import { AddStreamsDialog } from "../AddStreamsDialog";
import { FormSection } from "./FormSection";

type SeatState = "open" | "almost" | "full" | "unlimited";

/** How full a section is. `own` = the student already sits there (edit): their own seat is not "taken" from them. */
function seatState(load: SectionLoad | undefined, own: boolean): { state: SeatState; enrolled: number; capacity: number | null } {
  const enrolled = load?.enrolled ?? 0;
  const capacity = load?.capacity ?? null;
  if (capacity === null) return { state: "unlimited", enrolled, capacity };
  const others = enrolled - (own ? 1 : 0);
  if (others >= capacity) return { state: "full", enrolled, capacity };
  return { state: enrolled / capacity >= 0.85 ? "almost" : "open", enrolled, capacity };
}

const BADGE: Record<SeatState, { label: string; className: string; bar: string }> = {
  open: { label: "Open", className: "bg-success-soft text-success", bar: "bg-success" },
  almost: { label: "Almost full", className: "bg-warning-soft text-warning", bar: "bg-amber-500" },
  full: { label: "Full", className: "bg-danger-soft text-danger", bar: "bg-danger" },
  unlimited: { label: "No limit", className: "bg-primary-soft text-primary-deep", bar: "bg-primary" },
};

/** 11 or 12 for a class of the last two years (taught in streams), else null. */
const seniorOf = (c: ClassItem): 11 | 12 | null => {
  const number = classNumber(c.name);
  return number === 11 || number === 12 ? number : null;
};

const PRE_PRIMARY = /^(pre[-\s]?nursery|nursery|play\s?group|pg|lkg|ukg|kg|kg\s?[12]|jr\.?\s?kg|sr\.?\s?kg|pre[-\s]?primary|prep)$/i;

/**
 * The classes in groups with a small title: the school's departments in their order (and "Other classes"), or, for a school without
 * departments, pre-primary and the rest. One group shows no title.
 */
function classGroups(structure: AcademicStructure): { key: string; title: string; classes: ClassItem[] }[] {
  const byDepartment = structure.departments.length > 0 && structure.classes.some((c) => c.departmentId);
  const groups = byDepartment
    ? [
        ...structure.departments.map((d) => ({ key: d.id, title: d.name, classes: structure.classes.filter((c) => c.departmentId === d.id) })),
        { key: "none", title: "Other classes", classes: structure.classes.filter((c) => !c.departmentId || !structure.departments.some((d) => d.id === c.departmentId)) },
      ]
    : [
        { key: "pre", title: "Pre-primary", classes: structure.classes.filter((c) => PRE_PRIMARY.test(c.name.trim())) },
        { key: "school", title: "School", classes: structure.classes.filter((c) => !PRE_PRIMARY.test(c.name.trim())) },
      ];
  const filled = groups.filter((g) => g.classes.length > 0);
  return filled.length === 1 ? [{ ...filled[0], title: "" }] : filled;
}

/**
 * The section cards in one row of a fixed height: when they do not all fit, the row scrolls sideways (arrow keys, a trackpad, the thin
 * bar) and a soft fade at the edge says there is more that way.
 */
function ScrollRow({ label, children }: { label: string; children: ReactNode }) {
  const row = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState({ left: false, right: false });

  useEffect(() => {
    const el = row.current;
    if (!el) return;
    const look = () => setMore({ left: el.scrollLeft > 2, right: el.scrollLeft + el.clientWidth < el.scrollWidth - 2 });
    look();
    const observer = new ResizeObserver(look);
    observer.observe(el);
    el.addEventListener("scroll", look, { passive: true });
    return () => {
      observer.disconnect();
      el.removeEventListener("scroll", look);
    };
  }, []);

  return (
    <div className="relative">
      <div ref={row} role="radiogroup" aria-label={label} className="-mx-0.5 flex h-[4.75rem] items-stretch gap-2.5 overflow-x-auto px-0.5 [scrollbar-width:thin]">
        {children}
      </div>
      {more.left && <span aria-hidden className="pointer-events-none absolute inset-y-0 left-0 w-8 bg-gradient-to-r from-surface to-transparent" />}
      {more.right && <span aria-hidden className="pointer-events-none absolute inset-y-0 right-0 w-12 bg-gradient-to-l from-surface to-transparent" />}
    </div>
  );
}

/** The one height of the section row in every state (cards, one class's seats, no section, nothing picked yet). Lowered 2026-12-27 (owner: the window was too tall). */
const ROW_HEIGHT = "h-[4.75rem]";

/** The note that stands where the section cards would be (no class yet), at the same height, so nothing moves when a class is picked. */
const emptyBox = "flex h-[4.75rem] w-full items-center gap-2 rounded-xl border border-dashed border-border bg-background px-4 text-sm text-foreground-muted";

/**
 * Where the student sits this academic year, laid out so that nothing moves while it is filled in:
 *  - the class: chips by full name ("Class 1"), one line for each of the school's groups (Pre-primary / School, or its departments);
 *  - the section: one card per section of this year with how full it is (a bar, "25 of 40 seats filled", Open / Almost full / Full);
 *    a class with one section shows one wide line of its seats instead (nothing to choose between);
 *    a full one is dimmed and asks before it is picked; a class without sections shows "No section: joins the whole class";
 *  - the roll number, with the next free one (the one after the highest given) and Auto-assign to take it.
 * A live summary ("Class 6 · Section B · Roll 34") sits at the right of the Class label. The section row has one height in every state.
 */
export function PlacementFields({
  form,
  structure,
  capacity,
  ownSectionId,
  onPickFull,
  onFullClass,
  raisedTo = null,
  pickOnlySection = "withRoom",
  canAddStream = false,
  studentId,
  rollKept = false,
  index = 0,
  beside,
}: {
  /** A box put in the same line as the section and the roll number (the House on a student's page), so the window stays short. */
  beside?: ReactNode;
  form: StudentForm;
  structure: AcademicStructure;
  capacity: StudentCapacity | undefined;
  /** On a student's page: the section they already sit in (their own seat is not "taken"). */
  ownSectionId?: string | null;
  /** A full section was pressed: the page asks first, and picks it only on "yes". */
  onPickFull: (section: SectionItem, load: SectionLoad) => void;
  /** The class that is picked has no sections and no seat left: the page asks what to do. Without it the class box only says it is full. */
  onFullClass?: (klass: ClassItem, enrolled: number, capacity: number) => void;
  /** The seats the picked section (or class) will be raised to when the student is admitted, because the person said so. */
  raisedTo?: number | null;
  /**
   * A class with just one section has it picked with the class (there is nothing to choose). "always": even when it is full (Add student
   * asks what to do when Next is pressed on the Academic step). "withRoom": only when it has a seat (a student's page and a transfer have
   * no such question, so a full one is left for the person to press).
   */
  pickOnlySection?: "always" | "withRoom";
  /** The person may make classes: a stream of Class 11 or 12 the school lacks can be added right here. */
  canAddStream?: boolean;
  /** On a student's page: the student (their own roll number is not a clash with themselves). */
  studentId?: string;
  /** The student already has a roll number: it can be changed, not emptied (so the box is not "optional"). Not given on the admission page. */
  rollKept?: boolean;
  index?: number;
}) {
  const name = useId();
  const { values } = form;
  const klass = structure.classes.find((c) => c.id === values.classId);
  const loads = new Map((capacity?.sections ?? []).map((s) => [s.sectionId, s]));
  const picked = klass?.sections.find((s) => s.id === values.sectionId);

  // Class 11 and 12 are taught in streams, each its own class ("Class 11 Science"): they show as one chip each, and the stream is asked
  // before anything else. The class stays empty until a stream is picked, so a student is never put in "Class 11" as a whole.
  const [asked, setAsked] = useState<11 | 12 | null>(null);
  // The class a new stream is being added to.
  const [adding, setAdding] = useState<11 | 12 | null>(null);
  const seniorNumber = (klass ? seniorOf(klass) : null) ?? asked;
  const streamClasses = seniorNumber ? structure.classes.filter((c) => seniorOf(c) === seniorNumber && streamOf(c.name) !== null) : [];
  const streamMissing = seniorNumber !== null && !values.classId;

  // The next free roll number where the student is going: the picked section's, or the whole class's for a class without sections.
  const nextFree = !klass
    ? null
    : klass.sections.length === 0
      ? (capacity?.classes.find((c) => c.classId === klass.id)?.nextRollNumber ?? 1)
      : picked
        ? (loads.get(picked.id)?.nextRollNumber ?? 1)
        : null;
  const roll = values.rollNumber.trim();
  const rollOk = /^\d+$/.test(roll) && Number(roll) >= 1 && Number(roll) <= MAX_ROLL_NUMBER && !form.errorOf("rollNumber");
  // Who has this number already: asked only when the class (and its section, if it has them) is picked.
  const rollQuery =
    rollOk && klass && (klass.sections.length === 0 || picked)
      ? { rollNumber: Number(roll), classId: klass.id, ...(picked ? { sectionId: picked.id } : {}), ...(studentId ? { studentId } : {}) }
      : null;

  function pickClass(id: string, fromStream = false) {
    if (!fromStream) setAsked(null);
    if (id === values.classId) return;
    form.set("classId", id);
    const chosen = structure.classes.find((c) => c.id === id);
    const only = chosen?.sections.length === 1 ? chosen.sections[0] : null;
    const fits = only ? seatState(loads.get(only.id), only.id === ownSectionId).state !== "full" : false;
    form.set("sectionId", only && (pickOnlySection === "always" || fits) ? only.id : "");
  }

  function pickSenior(number: 11 | 12) {
    if (seniorNumber === number) return;
    setAsked(number);
    form.set("classId", "");
    form.set("sectionId", "");
  }

  function pickSection(id: string) {
    const section = klass?.sections.find((s) => s.id === id);
    const load = loads.get(id);
    if (section && load && seatState(load, id === ownSectionId).state === "full") onPickFull(section, load);
    else form.set("sectionId", id);
  }

  // The seats the person added to the picked section (they are written when the student is admitted) are on the page already.
  const seatsOf = (s: SectionItem) => {
    const load = loads.get(s.id);
    const lifted = raisedTo !== null && s.id === values.sectionId && load?.capacity != null && raisedTo > load.capacity;
    return { seat: seatState(lifted && load ? { ...load, capacity: raisedTo } : load, s.id === ownSectionId), lifted };
  };
  const pickedSeats = picked ? seatsOf(picked) : null;
  const pickedSeat = pickedSeats?.seat ?? null;
  // A class with one section is just the class: its section is never named ("Class 5", not "Class 5 - A").
  const split = !!klass && klass.sections.length > 1;
  const pickedName = klass && picked ? sectionedName(klass.name, picked.name, klass.sections.length) : "";
  const overLimit = !!picked && !!pickedSeat && pickedSeat.capacity !== null && pickedSeat.enrolled >= pickedSeat.capacity && picked.id !== ownSectionId;
  const sectionNote = picked && pickedSeat
    ? // One section: its line already says how full it is; only a raise or a seat over the limit is said again under it.
      !split && !pickedSeats?.lifted && !overLimit
      ? ""
      : pickedSeat.capacity === null
      ? `${pickedName}: ${pickedSeat.enrolled} student${pickedSeat.enrolled === 1 ? "" : "s"}, no seat limit.`
      : pickedSeats?.lifted
        ? `${pickedName}: ${pickedSeat.enrolled} of ${pickedSeat.capacity} seats taken, ${Math.max(0, pickedSeat.capacity - pickedSeat.enrolled)} left. Its seats become ${raisedTo} when you admit.`
        : `${pickedName}: ${pickedSeat.enrolled} of ${pickedSeat.capacity} seats taken${overLimit ? " (over the limit, as you chose)" : `, ${Math.max(0, pickedSeat.capacity - pickedSeat.enrolled)} left`}.`
    : klass && klass.sections.length > 0
      ? split ? `${plural(klass.sections.length, "section")} this year. Pick one.` : `Pick ${klass.name} to put the student in it.`
      : "";

  // A class with no sections holds its students itself, so its own seats are the limit (none set: no limit).
  const wholeClass =
    klass && klass.sections.length === 0 && klass.capacity !== null
      ? { capacity: klass.capacity, enrolled: capacity?.classes.find((c) => c.classId === klass.id)?.enrolled ?? 0 }
      : null;
  const wholeClassFull = wholeClass !== null && wholeClass.enrolled >= wholeClass.capacity && !(raisedTo !== null);

  /** The chips of the groups: a numbered class as its number, Class 11 and 12 once each (their streams are asked next). */
  const seen = new Set<number>();
  const chipsOf = (classes: ClassItem[]) =>
    classes.flatMap((c): ({ kind: "class"; c: ClassItem } | { kind: "senior"; number: 11 | 12 })[] => {
      const number = seniorOf(c);
      if (number === null) return [{ kind: "class", c }];
      if (seen.has(number)) return [];
      seen.add(number);
      return [{ kind: "senior", number }];
    });

  /** One round chip of the class or stream list. */
  // Every class by its full name, "Class 1", not "1" (2026-12-27, owner).
  const chip = (key: string, label: string, on: boolean, onPick: () => void, opts: { title?: string; text?: ReactNode; group?: string } = {}) => (
    <label key={key} className="relative block" title={opts.title ?? label}>
      <input type="radio" name={`${name}-${opts.group ?? "class"}`} value={key} checked={on} onChange={onPick} aria-label={label} className="peer sr-only" />
      <span
        className={cn(
          "inline-flex h-9 min-w-[5.25rem] cursor-pointer select-none items-center justify-center gap-1 rounded-lg border px-4 text-sm font-semibold transition-all duration-150",
          "peer-focus-visible:ring-4 peer-focus-visible:ring-primary/20",
          on ? "border-primary bg-primary text-primary-foreground shadow-card" : "border-border bg-surface text-foreground hover:-translate-y-0.5 hover:border-primary/50 hover:shadow-card"
        )}
      >
        {on && <Check className="size-3.5" aria-hidden />}
        {opts.text ?? label}
      </span>
    </label>
  );

  const summary = klass && (
    <p aria-live="polite" className="absolute -top-1 right-0 inline-flex h-7 max-w-[70%] items-center overflow-hidden whitespace-nowrap divide-x divide-emerald-300/70 rounded-full border border-emerald-300/70 bg-success-soft text-xs font-bold text-success">
      <span className="px-2.5">{klass.name}</span>
      {picked && split && <span className="px-2.5">Section {picked.name}</span>}
      {klass.sections.length === 0 && <span className="px-2.5">Whole class</span>}
      {roll && <span className="px-2.5">Roll {roll}</span>}
    </p>
  );

  return (
    <FormSection
      index={index}
      icon={FolderTree}
      title="Class and section"
      tip="A student has one class (and section) in each academic year. Next year's class is given at promotion; this year's place stays in their history."
    >
      {structure.classes.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border bg-background px-4 py-5 text-sm text-foreground-muted">
          Your school has no classes yet.{" "}
          <Link to="/school-class" className="font-semibold text-primary-deep underline-offset-2 hover:underline">
            Add them on the Classes page
          </Link>{" "}
          first.
        </p>
      ) : (
        <div className="space-y-5">
          {/* The live summary sits on the label's line, out of the flow, so it never changes the card's height. */}
          <Field id={fieldId("classId")} label="Class" error={streamMissing ? undefined : form.errorOf("classId")} className="relative">
            {summary}
            <div
              id={fieldId("classId")}
              tabIndex={-1}
              role="radiogroup"
              aria-label="Class"
              className="divide-y divide-border rounded-xl border border-border bg-background/60 px-4 outline-none"
            >
              {/* One line a group (Pre-primary, Primary, Middle, Secondary...): its name at the left, its classes by their full names. */}
              {classGroups(structure).map((group) => (
                <div key={group.key} className="flex min-w-0 flex-col gap-2 py-2 sm:flex-row sm:items-center sm:gap-4">
                  {group.title && <p className="shrink-0 text-[11px] font-bold uppercase tracking-wider text-foreground-muted sm:w-28">{group.title}</p>}
                  <div className="flex flex-wrap gap-2">
                    {chipsOf(group.classes).map((entry) =>
                      entry.kind === "senior"
                        ? chip(`senior-${entry.number}`, `Class ${entry.number}`, seniorNumber === entry.number, () => pickSenior(entry.number))
                        : chip(entry.c.id, entry.c.name, entry.c.id === values.classId, () => pickClass(entry.c.id))
                    )}
                  </div>
                </div>
              ))}
            </div>
          </Field>

          {seniorNumber !== null && (
            <Field id={fieldId("stream")} label={`Stream of Class ${seniorNumber}`} error={streamMissing && form.errorOf("classId") ? "Choose the stream" : undefined}>
              {streamClasses.length === 0 && !canAddStream ? (
                <p className="rounded-xl border border-dashed border-border bg-background px-4 py-4 text-sm text-foreground-muted">
                  Class {seniorNumber} has no streams yet.{" "}
                  <Link to="/school-class" className="font-semibold text-primary-deep underline-offset-2 hover:underline">
                    Add them on the Classes page
                  </Link>{" "}
                  first.
                </p>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  {streamClasses.length === 0 ? (
                    <p className="mr-1 text-sm text-foreground-muted">Class {seniorNumber} has no streams yet.</p>
                  ) : (
                    <div role="radiogroup" aria-label={`Stream of Class ${seniorNumber}`} className="flex flex-wrap gap-2">
                      {streamClasses.map((c) => chip(c.id, c.name, c.id === values.classId, () => pickClass(c.id, true), { text: streamOf(c.name), group: "stream" }))}
                    </div>
                  )}
                  {canAddStream && (
                    <button
                      type="button"
                      onClick={() => setAdding(seniorNumber)}
                      className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-lg border border-dashed border-primary/50 px-3.5 text-sm font-semibold text-primary-deep transition-colors hover:bg-primary-soft"
                    >
                      <Plus className="size-4" aria-hidden />
                      Add stream
                    </button>
                  )}
                </div>
              )}
            </Field>
          )}

          {/* The section (one row whose height never changes) with the roll number beside it, and `beside` (the House) in the same line
              (2026-12-27, owner: the window was too tall); under each other on a narrow screen. */}
          <div className={cn("grid gap-y-5", beside ? "gap-x-5 md:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_13rem_13rem]" : "gap-x-8 lg:grid-cols-[minmax(0,1fr)_17rem]")}>
            <Field
              id={fieldId("sectionId")}
              label={!klass ? "Section" : split || klass.sections.length === 0 ? `Section of ${klass.name}` : `Seats of ${klass.name}`}
              optional={!!klass && klass.sections.length === 0}
              error={form.errorOf("sectionId")}
              hint={<span className="block truncate">{sectionNote || " "}</span>}
              className="min-w-0"
            >
              <div id={fieldId("sectionId")} tabIndex={-1} className="outline-none">
                {!klass ? (
                  <p className={emptyBox}>{seniorNumber !== null ? "Pick the stream to see its sections." : "Pick a class to see its sections."}</p>
                ) : klass.sections.length === 0 ? (
                  <div
                    className={cn(
                      ROW_HEIGHT,
                      "flex w-full items-center gap-3 rounded-xl border px-4",
                      wholeClassFull ? "border-warning-line bg-warning-soft" : "border-primary/40 bg-primary-soft/50"
                    )}
                  >
                    <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-full", wholeClassFull ? "bg-warning-soft text-warning" : "bg-primary-soft text-primary-deep")}>
                      <Users className="size-5" aria-hidden />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold text-foreground">No section</p>
                      <p className="mt-0.5 text-xs text-foreground-muted">
                        {wholeClass === null
                          ? `${klass.name} has no sections this year: the student joins the whole class.`
                          : wholeClassFull
                            ? `${klass.name} is full: ${wholeClass.enrolled} of ${wholeClass.capacity} seats are taken.`
                            : raisedTo !== null && wholeClass.enrolled >= wholeClass.capacity
                              ? `${klass.name} has ${wholeClass.enrolled} of ${raisedTo} seats taken. Its seats become ${raisedTo} when you admit.`
                              : `${klass.name} has no sections this year: the student joins the whole class. ${wholeClass.enrolled} of ${wholeClass.capacity} seats taken.`}
                      </p>
                    </div>
                    {wholeClassFull && onFullClass ? (
                      <button
                        type="button"
                        onClick={() => onFullClass(klass, wholeClass.enrolled, wholeClass.capacity)}
                        className="shrink-0 rounded-lg border border-warning-line bg-surface px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-background"
                      >
                        Add seats or make sections
                      </button>
                    ) : (
                      <CircleCheck className="size-5 shrink-0 text-primary" aria-hidden />
                    )}
                  </div>
                ) : !split ? (
                  // One section is just the class (2026-12-27, owner: the small "UKG 20 of 40" card looked odd): one wide line with its seats.
                  (() => {
                    const only = klass.sections[0];
                    const { seat } = seatsOf(only);
                    const badge = BADGE[seat.state];
                    const on = only.id === values.sectionId;
                    const percent = seat.capacity ? Math.min(100, Math.round((seat.enrolled / seat.capacity) * 100)) : 100;
                    const left = seat.capacity === null ? null : Math.max(0, seat.capacity - seat.enrolled);
                    return (
                      <div role="radiogroup" aria-label={`Seats of ${klass.name}`}>
                        <label className="relative block">
                          <input type="radio" name={`${name}-section`} value={only.id} checked={on} onChange={() => pickSection(only.id)} className="peer sr-only" />
                          <span
                            className={cn(
                              cn(ROW_HEIGHT, "flex w-full cursor-pointer select-none items-center gap-3 rounded-xl border px-3.5 transition-all duration-150"),
                              "peer-focus-visible:ring-4 peer-focus-visible:ring-primary/20",
                              on ? "border-primary/40 bg-primary-soft/40" : "border-border bg-surface hover:border-primary/50 hover:shadow-card"
                            )}
                          >
                            <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary-deep">
                              <Users className="size-[18px]" aria-hidden />
                            </span>
                            <span className="flex min-w-0 flex-1 flex-col gap-1">
                              <span className="flex items-center justify-between gap-2">
                                <span className="truncate text-[15px] font-bold leading-tight text-foreground">{klass.name}</span>
                                <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold", badge.className)}>{badge.label}</span>
                              </span>
                              <span className="truncate text-xs text-foreground-muted">
                                {seat.capacity === null ? (
                                  `${seat.enrolled} student${seat.enrolled === 1 ? "" : "s"}, no seat limit`
                                ) : (
                                  <>
                                    <span className="font-semibold text-foreground">{`${seat.enrolled} of ${seat.capacity} seats filled`}</span>
                                    <span>{` · ${left} left`}</span>
                                  </>
                                )}
                              </span>
                              <span aria-hidden className="block h-1.5 overflow-hidden rounded-full bg-surface-muted">
                                <span className={cn("block h-full rounded-full", badge.bar)} style={{ width: `${percent}%`, opacity: seat.capacity === null ? 0.25 : 1 }} />
                              </span>
                            </span>
                          </span>
                        </label>
                      </div>
                    );
                  })()
                ) : (
                  <ScrollRow key={klass.id} label={`Section of ${klass.name}`}>
                    {klass.sections.map((s) => {
                      const { seat } = seatsOf(s);
                      const badge = BADGE[seat.state];
                      const on = s.id === values.sectionId;
                      const percent = seat.capacity ? Math.min(100, Math.round((seat.enrolled / seat.capacity) * 100)) : 0;
                      return (
                        <label key={s.id} className="relative block w-36 shrink-0">
                          <input type="radio" name={`${name}-section`} value={s.id} checked={on} onChange={() => pickSection(s.id)} className="peer sr-only" />
                          <span
                            className={cn(
                              "flex h-full cursor-pointer select-none flex-col justify-between rounded-xl border px-3.5 py-2 transition-all duration-150",
                              "peer-focus-visible:ring-4 peer-focus-visible:ring-primary/20",
                              on ? "border-primary bg-primary-soft/50 shadow-card ring-1 ring-primary" : "border-border bg-surface hover:border-primary/50 hover:shadow-card",
                              seat.state === "full" && !on && "opacity-60"
                            )}
                          >
                            <span className="flex items-center justify-between gap-2">
                              <span className="truncate text-lg font-bold leading-none text-foreground">{s.name}</span>
                              {on ? (
                                <span className="flex size-5 items-center justify-center rounded-full bg-primary text-white">
                                  <Check className="size-3" aria-hidden />
                                </span>
                              ) : (
                                <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-bold", badge.className)}>{badge.label}</span>
                              )}
                            </span>
                            <span className="text-xs text-foreground-muted">
                              {seat.capacity === null ? `${seat.enrolled} student${seat.enrolled === 1 ? "" : "s"}` : `${seat.enrolled} of ${seat.capacity} seats filled`}
                              {on && <span className="sr-only">, {badge.label}</span>}
                            </span>
                            <span aria-hidden className="h-1.5 overflow-hidden rounded-full bg-surface-muted">
                              <span className={cn("block h-full rounded-full", badge.bar)} style={{ width: `${seat.capacity === null ? 100 : percent}%`, opacity: seat.capacity === null ? 0.25 : 1 }} />
                            </span>
                          </span>
                        </label>
                      );
                    })}
                  </ScrollRow>
                )}
              </div>
            </Field>

            <Field id={fieldId("rollNumber")} label="Roll number" optional={!rollKept} error={form.errorOf("rollNumber")} hint={`Up to ${MAX_ROLL_DIGITS} digits, once in a section.`}>
              <div className="space-y-2">
                <div className="relative">
                  <Input {...form.bind("rollNumber", "digits")} icon={Hash} inputMode="numeric" maxLength={MAX_ROLL_DIGITS} placeholder="For example 12" className="pr-9" />
                  {rollOk && <CircleCheck className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-success" aria-hidden />}
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded-md bg-surface-muted px-2 py-1 text-xs font-semibold text-foreground-muted">
                    Next free: <span className="text-foreground">{nextFree ?? "-"}</span>
                  </span>
                  <button
                    type="button"
                    disabled={nextFree === null || roll === String(nextFree)}
                    onClick={() => {
                      if (nextFree === null) return;
                      form.set("rollNumber", String(nextFree));
                      form.touch("rollNumber");
                    }}
                    className="inline-flex h-7 items-center gap-1 rounded-md border border-border bg-surface px-2 text-xs font-semibold text-primary-deep transition-colors hover:border-primary/50 hover:bg-primary-soft disabled:pointer-events-none disabled:opacity-50"
                  >
                    <Wand2 className="size-3.5" aria-hidden />
                    Auto-assign
                  </button>
                </div>
                <RollNumberNote query={rollQuery} />
              </div>
            </Field>
            {beside && <div className="min-w-0">{beside}</div>}
          </div>
        </div>
      )}
      {adding !== null && (
        <AddStreamsDialog
          asks={[{ key: `${adding}:`, number: adding, asked: "" }]}
          structure={structure}
          onClose={() => setAdding(null)}
          onDone={([added]) => {
            setAdding(null);
            if (!added?.classId) return;
            // The new class is picked at once (its chip is lit when the classes are read again).
            setAsked(added.number);
            form.set("classId", added.classId);
            form.set("sectionId", "");
          }}
        />
      )}
    </FormSection>
  );
}
