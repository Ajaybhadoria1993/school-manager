import { useState } from "react";
import { GraduationCap, Plus } from "lucide-react";
import { MAX_CLASS_CAPACITY } from "../../constants/academics";
import { MAX_STREAM_NAME, SENIOR_STREAMS } from "../../constants/schoolOptions";
import { useCreateClassMutation } from "../../redux/api/academicsApi";
import { studentsApi } from "../../redux/api/studentsApi";
import { useAppDispatch } from "../../redux/hooks";
import type { AcademicStructure, StreamAnswer, StreamAsk } from "../../types";
import { classSeatsProblem, plural } from "../../utils/academics";
import { getApiError } from "../../utils/apiErrors";
import { cn } from "../../utils/helpers";
import { closestStream, newStreamProblem, streamClassName, streamDepartment, streamSeats, streamTitle, streamsOf } from "../../utils/streams";
import { AppModal, ModalError } from "../ui/AppModal";
import { Button } from "../ui/Button";
import { Field } from "../ui/Field";
import { Input } from "../ui/Input";
import { Select } from "../ui/Select";

const NEW = "new";
const SKIP = "skip";
const FORM_ID = "add-streams";

interface Draft {
  /** "new", "skip", or the school's own stream the file means. */
  choice: string;
  name: string;
  seats: string;
}

/**
 * Adds a stream of Class 11 or 12 the school does not have yet, from where it is needed: Add student (one stream, its name picked or
 * typed) and Bulk upload (every stream the file names and the school lacks; each can also be one the school already has, mistyped, or be
 * left for later). A new stream is a class of its own ("Class 11 Biology"), put in the department of the other streams.
 */
export function AddStreamsDialog({
  asks,
  structure,
  onClose,
  onDone,
}: {
  asks: StreamAsk[];
  structure: AcademicStructure;
  onClose: () => void;
  /** The streams answered (a new class, or one the school has): the page puts its rows or its student there. */
  onDone: (answers: StreamAnswer[]) => void;
}) {
  const dispatch = useAppDispatch();
  const [create] = useCreateClassMutation();
  const [drafts, setDrafts] = useState<Draft[]>(() =>
    asks.map((ask) => {
      const near = ask.asked ? closestStream(ask.asked, streamsOf(structure.classes, ask.number)) : undefined;
      return { choice: near ?? NEW, name: streamTitle(ask.asked), seats: String(streamSeats(structure.classes, ask.students)) };
    })
  );
  const [problems, setProblems] = useState<Record<number, { name?: string; seats?: string }>>({});
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  // The streams made by an earlier press that then failed on another: not made twice.
  const [made, setMade] = useState<Record<number, StreamAnswer>>({});

  const set = (at: number, change: Partial<Draft>) => {
    setDrafts((list) => list.map((d, i) => (i === at ? { ...d, ...change } : d)));
    setProblems((p) => ({ ...p, [at]: {} }));
    setFailed(null);
  };

  const toAdd = drafts.filter((d, i) => d.choice === NEW && !made[i]).length;
  const chosen = drafts.filter((d) => d.choice !== SKIP).length;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    // The dialog opens over the Add student form: its own submit must not submit that one too.
    e.stopPropagation();
    const found: Record<number, { name?: string; seats?: string }> = {};
    const seen = new Set<string>();
    drafts.forEach((d, i) => {
      if (d.choice !== NEW || made[i]) return;
      const { number } = asks[i];
      const key = `${number}:${d.name.trim().toLowerCase().replace(/[^a-z0-9]/g, "")}`;
      const name = newStreamProblem(d.name, number, structure.classes) ?? (seen.has(key) ? "This stream is listed twice" : null);
      seen.add(key);
      const seats = classSeatsProblem(d.seats);
      if (name || seats) found[i] = { ...(name ? { name } : {}), ...(seats ? { seats } : {}) };
    });
    setProblems(found);
    if (Object.keys(found).length > 0) return;

    setBusy(true);
    setFailed(null);
    const done: Record<number, StreamAnswer> = { ...made };
    let added = false;
    try {
      for (const [i, d] of drafts.entries()) {
        const { key, number, asked } = asks[i];
        if (done[i] || d.choice === SKIP) continue;
        if (d.choice !== NEW) {
          const klass = structure.classes.find((c) => c.name.toLowerCase() === streamClassName(number, d.choice).toLowerCase());
          done[i] = { key, number, asked, className: klass?.name ?? streamClassName(number, d.choice), classId: klass?.id ?? "" };
          continue;
        }
        // A name typed in small letters is written with capitals, as the school's other streams are.
        const name = streamClassName(number, streamTitle(d.name));
        const res = await create({ name, departmentId: streamDepartment(number, structure), capacity: Number(d.seats.trim()), sectionCount: 0 }).unwrap();
        done[i] = { key, number, asked, className: res.data.name, classId: res.data.id };
        added = true;
        setMade({ ...done });
      }
    } catch (err) {
      setFailed(getApiError(err)?.message ?? "Could not add the stream. Please try again.");
      setBusy(false);
      return;
    } finally {
      // The new classes have seats of their own.
      if (added) dispatch(studentsApi.util.invalidateTags(["Capacity"]));
    }
    setBusy(false);
    onDone(Object.values(done));
  }

  return (
    <AppModal
      title={asks.length === 1 ? "Add a stream" : "Streams your school does not have"}
      icon={GraduationCap}
      size="lg"
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" form={FORM_ID} loading={busy} disabled={busy || chosen === 0}>
            {!busy && <Plus className="size-4" aria-hidden />}
            {toAdd === 0 ? "Use it" : toAdd === 1 ? "Add stream" : `Add ${toAdd} streams`}
          </Button>
        </>
      }
    >
      <form id={FORM_ID} onSubmit={(e) => void submit(e)} noValidate className="space-y-4">
        {asks.map((ask, i) => {
          const draft = drafts[i];
          const have = streamsOf(structure.classes, ask.number);
          const ideas = SENIOR_STREAMS.filter((s) => !have.some((h) => h.toLowerCase() === s.toLowerCase()));
          return (
            <fieldset key={ask.key} className="space-y-3 rounded-xl border border-border p-3.5">
              <legend className="px-1 text-sm font-bold text-foreground">
                {ask.asked ? `Class ${ask.number} ${ask.asked}` : `Class ${ask.number}`}
                {!!ask.students && <span className="font-medium text-foreground-muted"> · {plural(ask.students, "student")} in your file</span>}
              </legend>
              {made[i] ? (
                <p className="text-sm font-semibold text-success">{made[i].className} added</p>
              ) : (
                <>
                  {ask.asked && (
                    <Select
                      aria-label={`What to do with Class ${ask.number} ${ask.asked}`}
                      value={draft.choice}
                      onChange={(choice) => set(i, { choice })}
                      options={[
                        { value: NEW, label: "Add it as a new stream" },
                        ...have.map((s) => ({ value: s, label: `It is ${streamClassName(ask.number, s)}` })),
                        { value: SKIP, label: "Not now" },
                      ]}
                    />
                  )}
                  {draft.choice === NEW && (
                    <>
                      {!ask.asked && ideas.length > 0 && (
                        <div role="group" aria-label={`Streams for Class ${ask.number}`} className="flex flex-wrap gap-1.5">
                          {ideas.map((idea) => (
                            <button
                              key={idea}
                              type="button"
                              aria-pressed={draft.name === idea}
                              onClick={() => set(i, { name: idea })}
                              className={cn(
                                "cursor-pointer rounded-full border px-3 py-1.5 text-sm font-semibold transition-colors",
                                draft.name === idea ? "border-primary bg-primary text-primary-foreground" : "border-border bg-surface text-foreground hover:border-primary/50 hover:bg-primary-soft"
                              )}
                            >
                              {idea}
                            </button>
                          ))}
                        </div>
                      )}
                      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_8rem]">
                        <Field id={`stream-name-${i}`} label="Stream" error={problems[i]?.name}>
                          <Input
                            id={`stream-name-${i}`}
                            value={draft.name}
                            maxLength={MAX_STREAM_NAME + 10}
                            autoComplete="off"
                            placeholder="For example Biology"
                            aria-invalid={!!problems[i]?.name || undefined}
                            onChange={(e) => set(i, { name: e.target.value })}
                          />
                        </Field>
                        <Field id={`stream-seats-${i}`} label="Seats" error={problems[i]?.seats}>
                          <Input
                            id={`stream-seats-${i}`}
                            inputMode="numeric"
                            value={draft.seats}
                            maxLength={String(MAX_CLASS_CAPACITY).length}
                            aria-invalid={!!problems[i]?.seats || undefined}
                            onChange={(e) => set(i, { seats: e.target.value })}
                          />
                        </Field>
                      </div>
                    </>
                  )}
                </>
              )}
            </fieldset>
          );
        })}
        <ModalError message={failed} />
      </form>
    </AppModal>
  );
}
