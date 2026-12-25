import { TimeBox } from "../ui/TimeBox";
import { clock12 } from "../../utils/clock";
import { useState } from "react";
import { CalendarClock, Pencil, Plus, Star, Trash2 } from "lucide-react";
import { Button as HeroButton } from "@heroui/react";
import { MAX_PROGRAM_NAME, MAX_SPECIAL_NOTE, OTHER_SPECIAL_DAY, SPECIAL_DAY_TITLES } from "../../constants/timetable";
import { useGetSpecialDaysQuery, useRemoveSpecialDayMutation, useSaveSpecialDayMutation } from "../../redux/api/timetableApi";
import { dayProblem } from "../../utils/schoolWeek";
import { generateDay, setupFromSlots, type DaySetup } from "../../utils/timings";
import { addDays } from "../../utils/calendar";
import { fieldErrorsOf } from "../../utils/fees";
import { todayInIndia } from "../../utils/students";
import type { ClassItem, SpecialDay } from "../../types";
import { ConfirmModal } from "../classes/ConfirmModal";
import { useSave } from "../classes/useSave";
import { AppModal, ModalError } from "../ui/AppModal";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { ChipPicker } from "../ui/ChipPicker";
import { DateBox } from "../ui/DateBox";
import { Field } from "../ui/Field";
import { Input, Textarea } from "../ui/Input";
import { MultiSelect, Select } from "../ui/Select";
import { useToast } from "../ui/toast-context";
import { DayFields } from "./DayFields";
import { DayFigures, ToggleRow } from "./TimingParts";
import { useShowProblem } from "../../hooks/useShowProblem";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** "Sat, 28 Nov". */
export function dayWords(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  return `${WEEKDAYS[d.getUTCDay()]}, ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

/** "Sat, 28 Nov" for one day, "Thu, 3 Dec to Sun, 6 Dec" for days in a row. */
export const daysWords = (from: string, to: string) => (to && to !== from ? `${dayWords(from)} to ${dayWords(to)}` : dayWords(from));

const isPreset = (title: string) => (SPECIAL_DAY_TITLES as readonly string[]).includes(title);

/** "09:00 to 12:00", or "No classes" for a day without rows. */
const hoursOf = (day: Pick<SpecialDay, "slots">) => (day.slots.length === 0 ? "No classes" : `${clock12(day.slots[0].start)} to ${clock12(day.slots[day.slots.length - 1].end)}`);
const classesOf = (day: Pick<SpecialDay, "classIds" | "classNames">) => (day.classIds.length === 0 ? "Whole school" : day.classNames.join(", "));

/**
 * One day with a timing of its own (2026-11-22, user: "alag button do, jisse kisi date ka time change kar du aur bata saku, jaise PTM hai to kis kis class
 * ka hai"): the first day and, for days in a row, the last one (2026-11-23: "3 se 6 tak"), what the day is (a list of the usual ones, and Other to
 * type another name), for the whole school or some classes, and that day's timing (the same boxes as the school's day, starting from the usual day)
 * or no classes at all. Save sends it; the classes' parents and teachers are told. An existing one can be changed or taken off.
 * Besides the classes (2026-12-04, user: "annual function, 15 Aug, 26 Jan, PTM, dance practice... aur parent ke liye note, paise lagne hon to"): a
 * program with its own hours, a note for the parents and money to bring, each behind a switch. The money is only told, nothing of Fees.
 * Opened from here and from the calendar (`initialDate`: the day clicked there).
 */
export function SpecialDayDialog(props: { day: SpecialDay | null; usual: DaySetup; classes: ClassItem[]; initialDate?: string; onClose: () => void }) {
  // The day on screen: a new one can give way to the one already on its date ("Change Half day", 2026-12-25), in the same window.
  const [day, setDay] = useState(props.day);
  return <SpecialDayForm key={day?.id ?? "new"} {...props} day={day} onOpen={setDay} />;
}

function SpecialDayForm({ day, usual, classes, initialDate, onClose, onOpen }: { day: SpecialDay | null; usual: DaySetup; classes: ClassItem[]; initialDate?: string; onClose: () => void; onOpen: (day: SpecialDay) => void }) {
  const { push } = useToast();
  // The school's special days (the list the page reads already): one day has one special day (2026-12-25, owner: "uss din dusra koi special day nahi
  // hoga, wahi edit kar lo"), the same rule as the server's SPECIAL_DAY_CLASH, said under the date with a way to open that one.
  const listed = useGetSpecialDaysQuery().data?.data.items ?? [];
  const [save] = useSaveSpecialDayMutation();
  const { busy, error, run, clearError } = useSave(onClose);
  const today = todayInIndia();
  const [date, setDate] = useState(day?.date ?? (initialDate && initialDate >= today ? initialDate : ""));
  // The last day of days in a row; "" (or the first day) for one day.
  const [endDate, setEndDate] = useState(day && day.endDate !== day.date ? day.endDate : "");
  // What the day is: one of the list, or Other with a name typed.
  const [kind, setKind] = useState(day ? (isPreset(day.title) ? day.title : OTHER_SPECIAL_DAY) : "");
  const [otherName, setOtherName] = useState(day && !isPreset(day.title) ? day.title : "");
  const title = kind === OTHER_SPECIAL_DAY ? otherName.trim() : kind;
  const last = endDate && endDate !== date ? endDate : date;
  const [scope, setScope] = useState<"all" | "some">(day && day.classIds.length > 0 ? "some" : "all");
  const [classIds, setClassIds] = useState<string[]>(day?.classIds ?? []);
  const [hasClasses, setHasClasses] = useState(day ? day.slots.length > 0 : true);
  const [setup, setSetup] = useState<DaySetup>(day && day.slots.length > 0 ? setupFromSlots(day.slots) : { ...usual });
  const [hasProgram, setHasProgram] = useState(Boolean(day?.activity));
  const [program, setProgram] = useState(day?.activity ?? { name: "", start: "", end: "" });
  const [note, setNote] = useState(day?.note ?? "");
  const edit = <T,>(set: (v: T) => void) => (v: T) => {
    clearError();
    set(v);
  };

  // Set once Save was pressed with something wrong, so even "Choose the date" is said.
  const [tried, setTried] = useState(false);
  const show = useShowProblem();
  const rows = hasClasses ? generateDay(setup).slots : [];
  // Days in a row that have begun keep their first day when changed.
  const started = day !== null && date === day.date && date < today;
  // Each box at the top says what is wrong with it under itself, all of them at once (2026-12-25, owner: "Choose the date" stood at the foot of
  // the form, far from the date box). A box left empty says so once Save was pressed; a wrong value says so at once.
  // Any number of special days on a day (2026-12-25, owner); a class's own wins over the whole school's. Said only when the same classes would get
  // two different timings that day (both the whole school, or a class in both), with a way to change that one: the server's SPECIAL_DAY_CLASH.
  const rowsKey = (slots: readonly { kind: string; start: string; end: string }[]) => slots.map((s) => `${s.kind}|${s.start}|${s.end}`).join();
  const sharedClass = (o: SpecialDay) => (scope === "some" ? o.classIds.find((c) => classIds.includes(c)) : undefined);
  const taken =
    date && last >= date
      ? listed.find(
          (o) =>
            o.id !== day?.id &&
            o.date <= last &&
            (o.endDate || o.date) >= date &&
            rowsKey(o.slots) !== rowsKey(rows) &&
            ((o.classIds.length === 0 && scope === "all") || sharedClass(o) !== undefined)
        )
      : undefined;
  const takenWho = taken ? (taken.classIds.length === 0 ? "The whole school" : (classes.find((c) => c.id === sharedClass(taken))?.name ?? "A class")) : "";
  const fieldProblems: [string, string | undefined, boolean][] = [
    [
      "special-date",
      !date ? "Choose the date" : date < today && !started ? "Choose today or a day to come" : taken ? `${takenWho} already has a timing on ${daysWords(taken.date, taken.endDate)}: ${taken.title}` : undefined,
      Boolean(date),
    ],
    ["special-end", date && last < date ? "The last day cannot be before the first" : undefined, true],
    ["special-kind", !kind ? "Choose what the day is" : undefined, false],
    ["special-title", kind && !title ? "Enter the name of the day" : undefined, false],
    ["special-classes", scope === "some" && classIds.length === 0 ? "Choose the classes" : undefined, false],
  ];
  const fieldError = (id: string) => {
    const found = fieldProblems.find(([at]) => at === id);
    return found && found[1] && (tried || found[2]) ? found[1] : undefined;
  };
  const firstField = fieldProblems.find(([, p]) => p);
  // The day's timing is said under its boxes (DayFields); the program's under its own boxes, once Save was pressed or a time is wrong.
  const restProblem = hasClasses ? dayProblem(setup) : undefined;
  const programName = hasProgram && !program.name.trim() ? "Enter the program name" : undefined;
  const programTime = !hasProgram
    ? undefined
    : !program.start || !program.end
      ? "Enter when the program starts and ends"
      : program.end > program.start
        ? undefined
        : "The program must end after it starts";
  const programShown = (id: "program-name" | "program-end") => (id === "program-name" ? (tried ? programName : undefined) : programTime && (tried || (program.start && program.end)) ? programTime : undefined);
  const problem = firstField?.[1] ?? restProblem ?? programName ?? programTime;
  // Where Save takes you: the first wrong box, from the top.
  const problemAt = firstField ? `${firstField[0]}-error` : restProblem ? "special-day-problem" : programName ? "program-name-error" : "program-end-error";

  // For a request the server finds wrong, the reason is in its details: "Invalid request data" alone says nothing.
  const reason = error ? (Object.values(fieldErrorsOf(error, () => error))[0] ?? error.message) : null;

  const send = () =>
    run(async () => {
      await save({
        ...(day ? { id: day.id } : {}),
        date,
        endDate: last,
        title,
        classIds: scope === "all" ? [] : classIds,
        slots: rows,
        activity: hasProgram ? { ...program, name: program.name.trim() } : null,
        note: note.trim() || null,
      }).unwrap();
      push("success", `${title} saved: ${daysWords(date, last)}`);
    });

  return (
    <AppModal
      title={day ? `Change ${day.title}` : "Special day"}
      icon={CalendarClock}
      size="lg"
      wide
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <HeroButton variant="secondary" onPress={onClose} isDisabled={busy}>
            Cancel
          </HeroButton>
          <HeroButton
            variant="primary"
            isPending={busy}
            onPress={() => {
              // Not switched off for a wrong box (2026-12-24): the reason is shown, brought into view and shaken.
              if (problem === undefined) return void send();
              setTried(true);
              show(problemAt);
            }}
          >
            Save
          </HeroButton>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-2">
            <Field id="special-date" label="First day" error={fieldError("special-date")}>
              <DateBox
                id="special-date"
                label="First day"
                value={date}
                min={today}
                clearable={false}
                onChange={edit(setDate)}
                shortcuts={[
                  { label: "Today", value: today },
                  { label: "Tomorrow", value: addDays(today, 1) },
                ]}
              />
            </Field>
            {/* That date has its special day already: it is changed there, not made twice (2026-12-25). */}
            {taken && (
              <Button variant="outline" size="sm" onClick={() => onOpen(taken)}>
                <Pencil className="size-4" aria-hidden />
                Change {taken.title}
              </Button>
            )}
          </div>
          {/* Days in a row (2026-11-23): left empty, it is one day. */}
          <Field id="special-end" label="Last day" optional error={fieldError("special-end")}>
            <DateBox id="special-end" label="Last day" value={endDate} min={date || today} onChange={edit(setEndDate)} />
          </Field>
          <Field id="special-kind" label="What is the day" error={fieldError("special-kind")}>
            <Select
              id="special-kind"
              placeholder="Choose the day"
              value={kind}
              onChange={edit(setKind)}
              options={[...SPECIAL_DAY_TITLES.map((t) => ({ value: t, label: t })), { value: OTHER_SPECIAL_DAY, label: "Other (type a name)" }]}
            />
          </Field>
          {kind === OTHER_SPECIAL_DAY && (
            <Field id="special-title" label="Name of the day" error={fieldError("special-title")}>
              <Input id="special-title" placeholder="Science fair" maxLength={40} value={otherName} onChange={(e) => edit(setOtherName)(e.target.value)} />
            </Field>
          )}
        </div>
        <Field id="special-scope" label="For">
          <ChipPicker
            label="For"
            value={scope}
            onChange={(v) => edit(setScope)(v as "all" | "some")}
            options={[
              { value: "all", label: "Whole school" },
              { value: "some", label: "Some classes" },
            ]}
          />
        </Field>
        {scope === "some" && (
          <Field id="special-classes" label="Classes" error={fieldError("special-classes")}>
            <MultiSelect id="special-classes" placeholder="Choose the classes" value={classIds} onChange={edit(setClassIds)} options={classes.map((c) => ({ value: c.id, label: c.name }))} />
          </Field>
        )}
        <ToggleRow title="Classes this day" switchLabel="Classes this day" on={hasClasses} onToggle={edit(setHasClasses)} offText="No classes this day">
          <span className="text-sm text-foreground-muted">Set the timing below</span>
        </ToggleRow>
        {hasClasses && (
          <>
            <DayFigures compact slots={rows} />
            <DayFields adaptive showEnd idPrefix="special" name="Special day" value={setup} onChange={edit(setSetup)} />
            {restProblem && !firstField && ((date && title) || tried) && (
              <p id="special-day-problem" tabIndex={-1} role="alert" className="text-sm font-medium text-danger outline-none">
                {restProblem}
              </p>
            )}
          </>
        )}
        {/* As the classes' row (2026-12-25, owner: the name box was squeezed beside the times): the switch on its row, the boxes under it. */}
        <ToggleRow title="Program or activity" sub="Function, practice, PTM" switchLabel="Program or activity" on={hasProgram} onToggle={edit(setHasProgram)} offText="Nothing besides the classes">
          <span className="text-sm text-foreground-muted">Set it below</span>
        </ToggleRow>
        {hasProgram && (
          <div className="space-y-3">
            <Field id="program-name" label="Program name" error={programShown("program-name")}>
              <Input id="program-name" placeholder="Dance practice" maxLength={MAX_PROGRAM_NAME} value={program.name} onChange={(e) => edit(setProgram)({ ...program, name: e.target.value })} />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field id="program-start" label="Program from">
                <TimeBox id="program-start" label="Program from" value={program.start} onChange={(start) => edit(setProgram)({ ...program, start })} />
              </Field>
              <Field id="program-end" label="Program to" error={programShown("program-end")}>
                <TimeBox id="program-end" label="Program to" value={program.end} onChange={(end) => edit(setProgram)({ ...program, end })} />
              </Field>
            </div>
          </div>
        )}
        <Field id="special-note" label="Note for parents" optional>
          <Textarea id="special-note" rows={2} placeholder="Come in white dress" maxLength={MAX_SPECIAL_NOTE} value={note} onChange={(e) => edit(setNote)(e.target.value)} />
        </Field>
        <ModalError message={reason} />
      </div>
    </AppModal>
  );
}

/**
 * The special days to come, on the School timings page: each with its date, what it is, for whom and its hours, and **Change** / **Take off** (asks
 * first). A day that is over is not listed (it stays as it was).
 */
export function SpecialDaysCard({ days, onChange, onAdd }: { days: SpecialDay[]; onChange: (day: SpecialDay) => void; onAdd: () => void }) {
  const { push } = useToast();
  const [remove] = useRemoveSpecialDayMutation();
  const [asking, setAsking] = useState<SpecialDay | null>(null);
  const today = todayInIndia();
  // Days in a row that have begun are still listed until their last day.
  const coming = days.filter((d) => (d.endDate || d.date) >= today);
  return (
    <Card role="region" aria-label="Special days" className="space-y-3 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-warning-soft text-warning">
            <Star className="size-5" />
          </span>
          <div className="min-w-0">
            <h2 className="text-section-heading">Special days</h2>
            <p className="text-sm text-foreground-muted">A PTM, a half day or an event: one day or days in a row</p>
          </div>
        </div>
        <Button variant="outline" size="sm" onClick={onAdd}>
          <Plus className="size-4" aria-hidden />
          Add special day
        </Button>
      </div>
      {coming.length === 0 ? (
        <p className="text-sm text-foreground-muted">No special day coming</p>
      ) : (
        <ul className="divide-y divide-border/70">
          {coming.map((d) => (
            <li key={d.id} aria-label={`${d.title} · ${daysWords(d.date, d.endDate)}`} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
              <div className="min-w-0">
                <p className="text-sm font-bold text-foreground">
                  {d.title} <span className="font-semibold text-foreground-muted">· {daysWords(d.date, d.endDate)}</span>
                </p>
                <p className="text-xs text-foreground-muted">
                  {classesOf(d)} · {hoursOf(d)}
                  {d.activity && ` · ${d.activity.name} ${clock12(d.activity.start)} to ${clock12(d.activity.end)}`}
                </p>
              </div>
              <div className="flex items-center gap-1">
                <button type="button" aria-label={`Change ${d.title}`} onClick={() => onChange(d)} className="cursor-pointer rounded-lg p-2 text-foreground-muted hover:bg-background hover:text-primary">
                  <Pencil className="size-4" aria-hidden />
                </button>
                <button type="button" aria-label={`Take off ${d.title}`} onClick={() => setAsking(d)} className="cursor-pointer rounded-lg p-2 text-foreground-muted hover:bg-danger-soft hover:text-danger">
                  <Trash2 className="size-4" aria-hidden />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {asking && (
        <ConfirmModal
          title={`Take off ${asking.title} (${daysWords(asking.date, asking.endDate)})?`}
          confirmLabel="Take off"
          onClose={() => setAsking(null)}
          onConfirm={async () => {
            await remove(asking.id).unwrap();
            push("success", `${asking.title} taken off`);
          }}
        >
          <p className="text-sm">{classesOf(asking)} will follow the usual timing that day.</p>
        </ConfirmModal>
      )}
    </Card>
  );
}
