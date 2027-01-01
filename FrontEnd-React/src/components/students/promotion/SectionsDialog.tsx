import { useState } from "react";
import { DoorOpen, LayoutGrid, Plus, Trash2, Undo2, Users } from "lucide-react";
import { MAX_SECTION_CAPACITY } from "../../../constants/academics";
import { useCan } from "../../../hooks/useCan";
import { useAddNextSectionMutation, useGetStructureQuery, useRemoveNextSectionMutation } from "../../../redux/api/academicsApi";
import { useShareSectionsMutation } from "../../../redux/api/studentsApi";
import type { Promotion, ShareWay } from "../../../types";
import { capitalizeFirst, nextSectionName, plural } from "../../../utils/academics";
import { MAX_ROOM } from "../../../utils/mediumPlans";
import type { NextClass } from "../../../utils/promotion";
import { useSave } from "../../classes/useSave";
import { AppModal, CancelButton, ModalError } from "../../ui/AppModal";
import { Button } from "../../ui/Button";
import { Field } from "../../ui/Field";
import { Input } from "../../ui/Input";
import { useToast } from "../../ui/toast-context";
import { useAsk } from "../../ui/useAsk";

const WAYS: { by: ShareWay; label: string; hint: string }[] = [
  { by: "same", label: "Same section as now", hint: "5-A goes to 6-A. Anyone without a matching section joins the smallest one." },
  { by: "equal", label: "Equal numbers", hint: "Splits students evenly. Most stay in the section they have." },
  { by: "marks", label: "By result", hint: "Top results go in the first section, and so on." },
];

/**
 * The sections one class has next year: one more or one less than now (for who may manage classes), and how the students who go up to it
 * are put in them. Every press is kept at once. This year's sections do not change.
 */
export function SectionsDialog({ promotion, next, onClose }: { promotion: Promotion; next: NextClass; onClose: () => void }) {
  const manages = useCan()("classes.manage");
  const { push } = useToast();
  const sure = useAsk();
  const { busy, error, run } = useSave(() => undefined);
  const [share] = useShareSectionsMutation();
  const [add] = useAddNextSectionMutation();
  const [remove] = useRemoveNextSectionMutation();
  const [adding, setAdding] = useState(false);
  // A section was added a moment ago: it may be empty until the students are put in the sections again.
  const [added, setAdded] = useState<string | null>(null);
  const { target, places, up, students } = next;
  const { className, removed = [] } = target;
  const year = promotion.toYear.name;
  const sections = places.filter((p) => p.name !== null);

  /** Does one thing, and says what the server said about it. */
  const press = (action: () => Promise<{ message?: string }>, after?: () => void) =>
    void run(async () => {
      const res = await action();
      push("success", res.message ?? "Saved");
      after?.();
    });
  const addSection = (section: { name: string; capacity?: number | null; room?: string | null }) =>
    press(
      () => add({ classId: target.classId, ...section }).unwrap(),
      () => {
        setAdding(false);
        setAdded(section.name);
      }
    );

  return (
    <AppModal title={`Sections of ${className} in ${year}`} icon={LayoutGrid} size="lg" busy={busy} asks={adding} onClose={onClose} footer={<CancelButton look="secondary" onClose={onClose} disabled={busy}>Close</CancelButton>}>
      <p className="text-sm text-foreground-muted">
        {plural(students, "student")} in {className} next year. This year's sections don't change.
      </p>
      {sure.dialog}

      {sections.length === 0 ? (
        <p className="rounded-xl bg-background px-4 py-3 text-sm text-foreground">{className} has no sections, so all its students are together.</p>
      ) : (
        <ul aria-label="Sections" className="divide-y divide-surface-muted rounded-xl border border-border">
          {sections.map((s) => (
            <li key={s.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
              <span className="flex-1 font-bold text-foreground">
                Section {s.name}
                {s.added && <span className="ml-2 rounded-full bg-primary-soft px-2 py-0.5 text-xs font-bold text-primary-deep">New</span>}
              </span>
              <span className="text-foreground-muted">
                {plural(s.students, "student")}
                {s.seats !== null && ` · ${plural(s.students > s.seats ? s.students : s.seats, "seat")}`}
              </span>
              {manages && (
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={`Remove section ${s.name}`}
                  disabled={busy}
                  onClick={() =>
                    sure.ask({ say: `Section ${s.name} of ${className} will be removed for ${year}.`, yes: "Yes, remove", danger: true }, () => {
                      setAdded(null);
                      press(async () => ({ message: (await remove(s.id).unwrap()).message }));
                    })
                  }
                >
                  <Trash2 className="size-4 text-danger" aria-hidden />
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}

      {manages && removed.length > 0 && (
        <ul aria-label="Removed sections" className="space-y-2">
          {removed.map((name) => (
            <li key={name} className="flex flex-wrap items-center gap-3 rounded-xl bg-background px-4 py-2.5 text-sm">
              <span className="flex-1 text-foreground-muted">
                Section {name} is removed for {year}.
              </span>
              <Button size="sm" variant="outline" disabled={busy} aria-label={`Put section ${name} back`} onClick={() => addSection({ name })}>
                <Undo2 className="size-4" aria-hidden />
                Put back
              </Button>
            </li>
          ))}
        </ul>
      )}

      {manages &&
        (adding ? (
          <AddSection className={className} taken={[...sections.map((s) => s.name!), ...removed]} busy={busy} problem={error?.message ?? null} onAdd={addSection} onCancel={() => setAdding(false)} />
        ) : (
          <Button size="sm" variant="outline" disabled={busy} onClick={() => setAdding(true)}>
            <Plus className="size-4" aria-hidden />
            Add a section
          </Button>
        ))}

      {sections.length > 1 && up > 0 && (
        <div role="group" aria-label="Put the students in the sections" className="space-y-2 border-t border-surface-muted pt-4">
          <p className="text-sm font-bold text-foreground">Rearrange the {plural(up, "student")} moving up</p>
          {sections.some((s) => s.name === added && s.students === 0) && <p className="text-sm font-semibold text-warning">Section {added} is empty. Choose how to fill it.</p>}
          <div className="grid gap-2 sm:grid-cols-3">
            {WAYS.map((w) => (
              <button
                key={w.by}
                type="button"
                disabled={busy}
                aria-label={w.label}
                onClick={() => press(() => share({ id: promotion.id, classId: target.classId, by: w.by }).unwrap(), () => setAdded(null))}
                className="cursor-pointer rounded-xl border border-border bg-surface p-3 text-left shadow-card transition-colors hover:border-primary/50 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <span className="block text-sm font-bold text-primary-deep">{w.label}</span>
                <span className="mt-0.5 block text-xs text-foreground-muted">{w.hint}</span>
              </button>
            ))}
          </div>
          <p className="text-xs text-foreground-muted">This replaces any sections you picked one by one. To move a single student, use Change beside their name.</p>
        </div>
      )}
      {!adding && <ModalError message={error?.message ?? null} />}
    </AppModal>
  );
}

/** The form of one more section. Seats and room are asked for where the school requires them, as for any section. */
function AddSection({ className, taken, busy, problem, onAdd, onCancel }: { className: string; taken: string[]; busy: boolean; problem: string | null; onAdd: (section: { name: string; capacity: number | null; room: string | null }) => void; onCancel: () => void }) {
  const required = useGetStructureQuery().data?.data.settings.sectionDetailsRequired ?? false;
  const [name, setName] = useState(() => nextSectionName(taken));
  const [seats, setSeats] = useState("");
  const [room, setRoom] = useState("");
  const [tried, setTried] = useState(false);
  const count = seats.trim() === "" ? null : Number(seats);
  const wrong = {
    name: name.trim() ? undefined : "Enter the section name.",
    seats: count === null ? (required ? "Enter the seats." : undefined) : Number.isInteger(count) && count >= 1 && count <= MAX_SECTION_CAPACITY ? undefined : `Seats must be a whole number from 1 to ${MAX_SECTION_CAPACITY}.`,
    room: required && !room.trim() ? "Enter the room." : undefined,
  };

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setTried(true);
    if (busy || Object.values(wrong).some(Boolean)) return;
    onAdd({ name: capitalizeFirst(name.trim().replace(/\s+/g, " ")), capacity: count, room: room.trim() || null });
  }

  return (
    <form onSubmit={submit} noValidate aria-label={`Add a section to ${className}`} className="space-y-3 rounded-xl border border-border bg-background/60 p-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <Field id="next-section-name" label="Section name" error={tried ? wrong.name : undefined}>
          <Input id="next-section-name" value={name} maxLength={20} autoFocus autoComplete="off" onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field id="next-section-seats" label="Seats" optional={!required} error={tried ? wrong.seats : undefined}>
          <Input id="next-section-seats" icon={Users} inputMode="numeric" maxLength={3} value={seats} onChange={(e) => setSeats(e.target.value)} />
        </Field>
        <Field id="next-section-room" label="Room" optional={!required} error={tried ? wrong.room : undefined}>
          <Input id="next-section-room" icon={DoorOpen} maxLength={MAX_ROOM} value={room} onChange={(e) => setRoom(e.target.value)} />
        </Field>
      </div>
      <ModalError message={problem} />
      <div className="flex justify-end gap-2">
        <Button type="button" size="sm" variant="outline" disabled={busy} onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" size="sm" loading={busy}>
          Add section
        </Button>
      </div>
    </form>
  );
}
