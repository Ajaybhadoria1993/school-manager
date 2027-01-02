import { useState } from "react";
import { ChevronDown, DoorOpen, Pencil, Plus, Trash2, TriangleAlert, UserRound } from "lucide-react";
import { Button as HeroButton } from "@heroui/react";
import { MAX_ROLL_NUMBER, MESSAGES } from "../../constants/students";
import { useGetStructureQuery } from "../../redux/api/academicsApi";
import {
  useAddExamRoomMutation,
  useDeleteExamRoomMutation,
  examsApi,
  useGetExamDutyTeachersQuery,
  useGetExamRoomsQuery,
  useSaveExamDutyMutation,
  useUpdateExamRoomMutation,
} from "../../redux/api/examsApi";
import type { ExamDetail, ExamRoom, ExamRooms } from "../../types";
import { useReadOnlyYear } from "../../hooks/useReadOnlyYear";
import { getApiError } from "../../utils/apiErrors";
import { classesOfExam } from "../../utils/exams";
import { cn } from "../../utils/helpers";
import { seatingSheets } from "../../utils/sheets/exams";
import { useAppDispatch } from "../../redux/hooks";
import { PrintButtons } from "../print/PrintButtons";
import { AppModal } from "../ui/AppModal";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { Input } from "../ui/Input";
import { MultiSelect, Select } from "../ui/Select";
import { Skeleton } from "../ui/Skeleton";
import { useToast } from "../ui/toast-context";
import { LeaveGuard } from "../ui/LeaveGuard";

/** The highest roll number a school gives (the server's MAX_ROLL_NUMBER). */
const MAX_ROLL = MAX_ROLL_NUMBER;
/** How many roll numbers a new run takes by default: a room of thirty. */
const ROOM_SIZE = 30;
/** The most teachers on duty in a room (the server's MAX_DUTY_TEACHERS). */
const MAX_DUTY = 2;

interface Draft {
  room: string;
  classId: string;
  sectionId: string;
  fromRoll: string;
  toRoll: string;
}

/** "  Room  101 " and "room 101" are one room (the server's `roomKeyOf`). */
const roomKeyOf = (room: string) => room.trim().toLowerCase().replace(/\s+/g, " ");

const childrenText = (n: number) => `${n} ${n === 1 ? "child" : "children"}`;

/**
 * The classes with children still out of a room, in one line (2026-12-04, the user: "box ek line ka kar do"; a school with many classes had four
 * rows of them): how many classes and children, and Show opens them by name.
 */
function LeftOut({ left }: { left: ExamRooms["left"] }) {
  const [open, setOpen] = useState(false);
  const classCount = new Set(left.map((l) => l.classId)).size;
  const withoutRoom = left.reduce((n, l) => n + l.withoutRoom, 0);
  const withoutRoll = left.reduce((n, l) => n + l.withoutRoll, 0);
  const summary = [`${classCount} ${classCount === 1 ? "class" : "classes"}`, withoutRoom > 0 && childrenText(withoutRoom), withoutRoll > 0 && `${withoutRoll} without a roll number`]
    .filter(Boolean)
    .join(" · ");

  return (
    <Card role="region" aria-label="Not in a room yet" className="border-warning-line bg-warning-soft/60 px-5 py-2.5 text-sm">
      <div className="flex items-center gap-2">
        <TriangleAlert className="size-4 shrink-0 text-warning" aria-hidden />
        <p className="min-w-0 truncate">
          <span className="font-semibold text-foreground">Not in a room yet:</span>
          <span className="ml-1.5 text-foreground">{summary}</span>
        </p>
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="ml-auto inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg px-2 py-0.5 font-semibold text-primary-deep hover:bg-surface focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20"
        >
          {open ? "Hide" : "Show"}
          <ChevronDown className={cn("size-4 transition-transform", open && "rotate-180")} aria-hidden />
        </button>
      </div>
      {open && (
        <div className="mt-2 flex flex-wrap gap-2">
          {left.map((l) => (
            <span key={`${l.classId}:${l.sectionId ?? ""}`} className="rounded-lg bg-surface px-2.5 py-1 font-semibold text-foreground ring-1 ring-inset ring-border">
              {l.place}
              {l.withoutRoom > 0 && <span className="font-normal text-foreground-muted">{` · ${childrenText(l.withoutRoom)}`}</span>}
              {l.withoutRoll > 0 && <span className="font-normal text-foreground-muted">{` · ${l.withoutRoll} without a roll number`}</span>}
            </span>
          ))}
        </div>
      )}
    </Card>
  );
}

/**
 * Exam > Rooms (2026-11-27, the user: "Room number: kitne se kitne bacche kis room mein rahenge"): each room with the run of roll numbers of a class
 * (or section) that sits in it, and how many children that is; a room can hold runs of several classes. Add room (and a run's pencil) writes a row:
 * the room, the class, its section, from and to (a new run starts after the last one of that class, thirty long), and its Children cell counts the
 * run while it is written (from the roll numbers the rooms read brings); the bin takes a run away. The classes or sections with children still out
 * of a room are counted on top in one line, by name on Show (and the ones with no roll number yet, which are given on Students). The school's sections are read only when a row is
 * written.
 *
 * **On duty** (2026-11-27, the user: "kis room mein kaun sa teacher rahega, ek room mein 1 ya 2 teacher"): every run of a room says its teachers. They are
 * changed with the rest of the row (2026-12-09, the user: one pencil for everything): the row's editor has a box for one or two of the school's teachers (read only then;
 * a teacher on duty in another room is greyed out), and Save sends the run, then the teachers when they were touched; none picked takes them off. The teachers hear it
 * and see it on their home.
 */
export function ExamRoomsPanel({ exam, examPicker }: { exam: ExamDetail; examPicker: React.ReactNode }) {
  const pastYear = useReadOnlyYear();
  const readOnly = pastYear || !!exam.closed;
  const toast = useToast();
  const dispatch = useAppDispatch();
  const res = useGetExamRoomsQuery(exam.id);
  const data = res.currentData?.data;
  const [editing, setEditing] = useState<{ room: ExamRoom | null; was: string } | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [tried, setTried] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [asking, setAsking] = useState<ExamRoom | null>(null);
  // The teachers picked in the open row (2026-12-09, the user: one pencil for everything), and whether they were touched: left alone, the room's own are not sent.
  const [dutyDraft, setDutyDraft] = useState<string[]>([]);
  const [dutyTouched, setDutyTouched] = useState(false);
  const structure = useGetStructureQuery(undefined, { skip: editing === null });
  const teachers = useGetExamDutyTeachersQuery(exam.id, { skip: editing === null });
  const [add, adding] = useAddExamRoomMutation();
  const [change, changing] = useUpdateExamRoomMutation();
  const [remove, removing] = useDeleteExamRoomMutation();
  const [saveDutyOf] = useSaveExamDutyMutation();
  const classes = classesOfExam(exam);
  const sectionsOf = (classId: string) => structure.data?.data.classes.find((c) => c.id === classId)?.sections ?? [];

  /** Where a new run of this class (or section) starts: after the last run of it. */
  const nextRun = (classId: string, sectionId: string) => {
    const top = Math.max(0, ...(data?.items ?? []).filter((r) => r.classId === classId && (r.sectionId ?? "") === sectionId).map((r) => r.toRoll));
    const from = Math.min(top + 1, MAX_ROLL);
    return { fromRoll: String(from), toRoll: String(Math.min(from + ROOM_SIZE - 1, MAX_ROLL)) };
  };

  function open(room: ExamRoom | null) {
    const classId = room?.classId ?? data?.left[0]?.classId ?? classes[0]?.id ?? "";
    const sectionId = room ? (room.sectionId ?? "") : (data?.left[0]?.classId === classId ? (data.left[0].sectionId ?? "") : "");
    const start: Draft = room ? { room: room.room, classId, sectionId, fromRoll: String(room.fromRoll), toRoll: String(room.toRoll) } : { room: "", classId, sectionId, ...nextRun(classId, sectionId) };
    setEditing({ room, was: JSON.stringify(start) });
    setDraft(start);
    setTried(false);
    setFailed(null);
    setDutyDraft([]);
    setDutyTouched(false);
  }
  const close = () => {
    setEditing(null);
    setDraft(null);
  };

  const sections = draft ? sectionsOf(draft.classId) : [];
  const from = Number(draft?.fromRoll);
  const to = Number(draft?.toRoll);
  const rollsBad = !Number.isInteger(from) || !Number.isInteger(to) || from < 1 || to < 1 || from > MAX_ROLL || to > MAX_ROLL || to < from;
  // The children of this run are in a room already (2026-12-09, the user): a run of the same class or section that shares a roll number, in any room (the same one too).
  // The server says the same when it is asked.
  const taken = draft && !rollsBad ? data?.items.find((r) => r.id !== editing?.room?.id && r.classId === draft.classId && (r.sectionId ?? "") === draft.sectionId && r.fromRoll <= to && r.toRoll >= from) : undefined;
  const problems = draft
    ? {
        room: draft.room.trim() === "" ? "Enter the room" : undefined,
        section: sections.length > 0 && draft.sectionId === "" ? "Choose the section" : undefined,
        rolls:
          !Number.isInteger(from) || !Number.isInteger(to) || from < 1 || to < 1 || from > MAX_ROLL || to > MAX_ROLL
            ? MESSAGES.rollNumber
            : to < from
              ? "The last roll number cannot be before the first"
              : taken
                ? `${taken.place} roll ${taken.fromRoll} to ${taken.toRoll}${taken.students > 0 ? ` (${childrenText(taken.students)})` : ""} is in ${taken.room} already`
                : undefined,
      }
    : {};
  const shown = (key: keyof typeof problems) => (tried ? problems[key] : undefined);

  function chooseClass(classId: string) {
    if (!draft) return;
    const first = sectionsOf(classId)[0]?.id ?? "";
    setDraft({ ...draft, classId, sectionId: first, ...(editing?.room ? {} : nextRun(classId, first)) });
  }
  function chooseSection(sectionId: string) {
    if (!draft) return;
    setDraft({ ...draft, sectionId, ...(editing?.room ? {} : nextRun(draft.classId, sectionId)) });
  }

  async function save() {
    if (!editing || !draft) return;
    setTried(true);
    setFailed(null);
    if (Object.values(problems).some(Boolean)) return;
    const body = { room: draft.room.trim(), classId: draft.classId, sectionId: draft.sectionId || null, fromRoll: from, toRoll: to };
    const said = (err: unknown, fallback: string) => {
      const e = getApiError(err);
      const detail = Array.isArray(e?.details) ? (e.details as { message?: string }[]).find((d) => typeof d?.message === "string")?.message : undefined;
      return detail ?? e?.message ?? fallback;
    };
    try {
      if (editing.room) await change({ examId: exam.id, roomId: editing.room.id, ...body }).unwrap();
      else await add({ examId: exam.id, ...body }).unwrap();
    } catch (err) {
      setFailed(said(err, "Could not save the room. Please try again."));
      return;
    }
    // The room is in; its teachers go after it (the server knows a room by its name). A refusal of theirs is said, the room stays saved.
    try {
      if (dutyTouched) await saveDutyOf({ examId: exam.id, room: body.room, teacherIds: dutyValue }).unwrap();
      toast.push("success", `${body.room} is saved.`);
    } catch (err) {
      toast.push("error", `${body.room} is saved, but its teachers are not: ${said(err, "please try again")}`);
    }
    close();
  }

  async function takeAway() {
    if (!asking) return;
    try {
      await remove({ examId: exam.id, roomId: asking.id }).unwrap();
      toast.push("success", `${asking.room} is taken away.`);
    } catch (err) {
      toast.push("error", getApiError(err)?.message ?? "Could not take it away. Please try again.");
    }
    setAsking(null);
  }

  if (!data) {
    return (
      <div className="space-y-4">
        {examPicker}
        {res.isFetching ? <Skeleton className="h-64 rounded-2xl" /> : <Card className="px-5 py-8 text-center text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the rooms."}</Card>}
      </div>
    );
  }

  const busy = adding.isLoading || changing.isLoading;
  /** How many children the run being written holds: the roll numbers of its class or section between from and to ("–" until it is a run). */
  const liveCount = (() => {
    if (!draft || rollsBad || (sections.length > 0 && draft.sectionId === "")) return null;
    const numbers = data.rolls?.find((r) => r.classId === draft.classId && (r.sectionId ?? "") === draft.sectionId)?.numbers;
    return numbers ? numbers.filter((n) => n >= from && n <= to).length : null;
  })();

  // A room's teachers show on every run of it (2026-12-09, the user: the second row shows the same name too).
  const dutyOf = new Map((data.duties ?? []).map((d) => [roomKeyOf(d.room), d]));
  const anyEditor = editing !== null;
  // The teachers of the row being written: what was picked, else the ones its room has already (a run put into a room that has teachers shows them).
  const dutyValue = draft ? (dutyTouched ? dutyDraft : (dutyOf.get(roomKeyOf(draft.room))?.teachers.map((t) => t.id) ?? [])) : [];

  /** The teachers to pick from: the school's (read when a row is opened), each on duty in another room greyed out and saying the room. */
  const dutyChoices = (room: string) => {
    const elsewhere = new Map((data.duties ?? []).filter((d) => roomKeyOf(d.room) !== roomKeyOf(room)).flatMap((d) => d.teachers.map((t) => [t.id, d.room] as const)));
    const list = teachers.data?.data.items ?? dutyOf.get(roomKeyOf(room))?.teachers ?? [];
    return {
      options: list.map((t) => ({ value: t.id, label: elsewhere.has(t.id) ? `${t.name} · ${elsewhere.get(t.id)}` : t.name })),
      // Two picked: no third.
      disabled: list.filter((t) => elsewhere.has(t.id) || (dutyValue.length >= MAX_DUTY && !dutyValue.includes(t.id))).map((t) => t.id),
    };
  };

  /** A room's teachers, to read (they are changed from the room's pencil, with the rest of the row). */
  const dutyCell = (r: ExamRoom) => {
    const current = dutyOf.get(roomKeyOf(r.room))?.teachers ?? [];
    return (
      <td className="px-4 py-3">
        {current.length > 0 ? (
          <span className="space-y-0.5">
            {current.map((t) => (
              <span key={t.id} className="flex items-center gap-1.5 font-semibold text-foreground">
                <UserRound className="size-3.5 shrink-0 text-foreground-muted" aria-hidden />
                {t.name}
              </span>
            ))}
          </span>
        ) : (
          <span className="text-foreground-muted">–</span>
        )}
      </td>
    );
  };

  const editorRow = (key: string) =>
    draft && (
      <tr key={key} className="bg-primary-soft/30 align-top">
        <td className="px-4 py-2.5">
          <Input aria-label="Room" placeholder="Room 101" maxLength={40} value={draft.room} aria-invalid={shown("room") ? true : undefined} onChange={(e) => setDraft({ ...draft, room: e.target.value })} />
          {shown("room") && <p className="mt-1 text-xs font-medium text-danger">{shown("room")}</p>}
          {failed && (
            <p role="alert" className="mt-1 text-xs font-medium text-danger">
              {failed}
            </p>
          )}
        </td>
        <td className="px-3 py-2.5">
          <div className="flex gap-2">
            <Select id={`room-class-${key}`} aria-label="Class" value={draft.classId} options={classes.map((c) => ({ value: c.id, label: c.name }))} onChange={chooseClass} />
            {sections.length > 1 && (
              <Select id={`room-section-${key}`} aria-label="Section" placeholder="Section" value={draft.sectionId} invalid={!!shown("section")} options={sections.map((s) => ({ value: s.id, label: s.name }))} onChange={chooseSection} className="w-32 shrink-0" />
            )}
          </div>
          {shown("section") && <p className="mt-1 text-xs font-medium text-danger">{shown("section")}</p>}
        </td>
        <td className="px-3 py-2.5">
          <div className="flex items-center gap-1.5">
            <Input type="number" aria-label="From roll" min={1} max={MAX_ROLL} value={draft.fromRoll} aria-invalid={shown("rolls") ? true : undefined} onChange={(e) => setDraft({ ...draft, fromRoll: e.target.value })} className="w-40" />
            <span className="text-foreground-muted">to</span>
            <Input type="number" aria-label="To roll" min={1} max={MAX_ROLL} value={draft.toRoll} aria-invalid={shown("rolls") ? true : undefined} onChange={(e) => setDraft({ ...draft, toRoll: e.target.value })} className="w-40" />
          </div>
          {shown("rolls") && <p className="mt-1 text-xs font-medium text-danger">{shown("rolls")}</p>}
        </td>
        <td className="px-4 py-3">
          <output aria-label="Children in this run" className={liveCount === null ? "text-foreground-muted" : "font-semibold text-foreground"}>
            {liveCount === null ? "–" : liveCount}
          </output>
        </td>
        <td className="px-3 py-2.5">
          {(() => {
            const choices = dutyChoices(draft.room);
            return (
              <MultiSelect
                id={`duty-${key}`}
                aria-label={`Teachers on duty in ${draft.room.trim() || "this room"}`}
                placeholder={teachers.isFetching && !teachers.data ? "Loading…" : "Pick 1 or 2 teachers"}
                value={dutyValue}
                options={choices.options}
                disabledValues={choices.disabled}
                onChange={(ids) => {
                  setDutyDraft(ids);
                  setDutyTouched(true);
                }}
              />
            );
          })()}
        </td>
        <td className="px-3 py-2.5">
          <div className="flex justify-end gap-1.5">
            <Button size="sm" onClick={() => void save()} disabled={busy}>
              Save
            </Button>
            <Button size="sm" variant="ghost" onClick={close} disabled={busy}>
              Cancel
            </Button>
          </div>
        </td>
      </tr>
    );

  const roomCount = new Set(data.items.map((r) => r.room.toLowerCase())).size;
  /** The plan, then each room with its children by name: they are read only now. */
  const paper = async () => seatingSheets(data, (await dispatch(examsApi.endpoints.getExamRoster.initiate(exam.id, { subscribe: false, forceRefetch: true })).unwrap()).data.items, exam.name);

  return (
    <div className="space-y-4">
      <LeaveGuard when={!!editing && (dutyTouched || JSON.stringify(draft) !== editing.was)} params={["exam", "tab"]} />
      {/* The exam, how many rooms and Add room on one line (2026-12-04). */}
      <div data-filters className="flex flex-wrap items-end gap-x-4 gap-y-2">
        {examPicker}
        <p className="flex items-center gap-2 pb-2.5 text-sm font-semibold text-foreground">
          <DoorOpen className="size-4 text-foreground-muted" aria-hidden />
          {`${roomCount} ${roomCount === 1 ? "room" : "rooms"}`}
          <span className="font-normal text-foreground-muted">{`· ${data.items.reduce((n, r) => n + r.students, 0)} children seated`}</span>
        </p>
        <div className="mb-1 ml-auto flex flex-wrap gap-2">
          {data.items.length > 0 && <PrintButtons make={paper} disabled={anyEditor || res.isFetching} />}
          {!readOnly && (
            <Button size="sm" onClick={() => open(null)} disabled={anyEditor}>
              <Plus className="size-4" aria-hidden />
              Add room
            </Button>
          )}
        </div>
      </div>

      {data.left.length > 0 && <LeftOut left={data.left} />}

      <Card className="overflow-hidden">
        {data.items.length === 0 && !editing ? (
          <p className="px-5 py-12 text-center text-sm font-semibold text-foreground-muted">No rooms yet</p>
        ) : (
          <div className="relative overflow-x-auto">
            <table aria-label="Rooms" className="w-full min-w-[64rem] text-left text-sm">
              <colgroup>
                <col className="w-48" />
                <col className="w-72" />
                <col className="w-60" />
                <col className="w-40" />
                <col className="w-72" />
                <col className="w-36" />
              </colgroup>
              <thead className="bg-surface-muted/50">
                <tr className="text-xs font-bold uppercase tracking-wide text-foreground-muted">
                  <th scope="col" className="px-4 py-3">Room</th>
                  <th scope="col" className="px-4 py-3">Class</th>
                  <th scope="col" className="px-4 py-3">Roll numbers</th>
                  <th scope="col" className="px-4 py-3">Children</th>
                  <th scope="col" className="px-4 py-3">On duty</th>
                  <th scope="col" className="px-4 py-3">
                    <span className="sr-only">Change</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {editing && editing.room === null && editorRow("new")}
                {data.items.map((r) =>
                  editing?.room?.id === r.id ? (
                    editorRow(r.id)
                  ) : (
                    <tr key={r.id} className="align-top transition-colors hover:bg-surface-muted/40">
                      <td className="px-4 py-3 font-bold text-foreground">{r.room}</td>
                      <td className="px-4 py-3 font-semibold text-foreground">{r.place}</td>
                      <td className="px-4 py-3 text-foreground">{r.fromRoll === r.toRoll ? `${r.fromRoll}` : `${r.fromRoll} to ${r.toRoll}`}</td>
                      <td className="px-4 py-3 text-foreground">{r.students}</td>
                      {dutyCell(r)}
                      <td className="px-3 py-2">
                        {!readOnly && (
                          <span className="flex justify-end gap-1">
                            <Button variant="ghost" size="sm" aria-label={`Change ${r.room}, ${r.place}`} onClick={() => open(r)} disabled={anyEditor}>
                              <Pencil className="size-4" aria-hidden />
                            </Button>
                            <Button variant="ghost" size="sm" aria-label={`Take ${r.room}, ${r.place} away`} className="hover:text-danger" onClick={() => setAsking(r)} disabled={anyEditor}>
                              <Trash2 className="size-4" aria-hidden />
                            </Button>
                          </span>
                        )}
                      </td>
                    </tr>
                  )
                )}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {asking && (
        <AppModal
          title={`Take ${asking.room} away?`}
          icon={Trash2}
          tone="danger"
          size="sm"
          busy={removing.isLoading}
          onClose={() => setAsking(null)}
          footer={
            <>
              <HeroButton variant="secondary" onPress={() => setAsking(null)} isDisabled={removing.isLoading}>
                Cancel
              </HeroButton>
              <HeroButton variant="danger" isPending={removing.isLoading} onPress={() => void takeAway()}>
                Take away
              </HeroButton>
            </>
          }
        >
          <p className="text-sm text-foreground">{`${asking.place} roll ${asking.fromRoll} to ${asking.toRoll} will have no room.`}</p>
        </AppModal>
      )}
    </div>
  );
}
