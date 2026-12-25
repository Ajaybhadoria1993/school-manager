import { useState } from "react";
import { ArrowRight, Archive, BookOpen, BookX, Check, ClipboardCheck, Filter, Info, Palette, Pencil, Plus, RotateCcw, Search, SearchX, type LucideIcon } from "lucide-react";
import { Button as HeroButton, Tooltip } from "@heroui/react";
import { SUBJECT_PRESETS } from "../../constants/timetable";
import { useReadOnlyYear } from "../../hooks/useReadOnlyYear";
import { useCreateSubjectMutation, useGetSubjectsByClassQuery, useGetSubjectsQuery, useQuickAddSubjectsMutation, useUpdateSubjectMutation } from "../../redux/api/timetableApi";
import { getApiError } from "../../utils/apiErrors";
import { cn } from "../../utils/helpers";
import type { ClassSubjects, Subject, SubjectCategory } from "../../types";
import { ConfirmModal } from "../../components/classes/ConfirmModal";
import { useSave } from "../../components/classes/useSave";
import { useShowProblem } from "../../hooks/useShowProblem";
import { StudentPager } from "../../components/students/StudentPager";
import { FilterSelect } from "../../components/ui/FilterBar";
import { StudentFormHeader } from "../../components/students/StudentFormHeader";
import { AppModal, ModalError } from "../../components/ui/AppModal";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Field } from "../../components/ui/Field";
import { Input } from "../../components/ui/Input";
import { Select } from "../../components/ui/Select";
import { Skeleton } from "../../components/ui/Skeleton";
import { useToast } from "../../components/ui/toast-context";

const KINDS = [
  { value: "academic", label: "Subject with marks" },
  { value: "activity", label: "Activity, no marks (PT, Art, Library)" },
];
const kindLabel = (c: SubjectCategory) => (c === "academic" ? "With marks" : "Activity");
/** Subjects to a page of the table. */
const PAGE = 10;
const keyOf = (name: string) => name.trim().toLowerCase().replace(/\s+/g, " ");

/** What the server said about one box of a form (`details` are { path, message }). */
function fieldErrors(error: { details?: unknown } | null | undefined): Record<string, string> {
  const details = Array.isArray(error?.details) ? (error.details as { path?: string; message?: string }[]) : [];
  return Object.fromEntries(details.filter((d) => d.path && d.message).map((d) => [d.path!, d.message!]));
}

function SubjectDialog({ subject, onClose }: { subject: Subject; onClose: () => void }) {
  const [update] = useUpdateSubjectMutation();
  const { push } = useToast();
  const [name, setName] = useState(subject.name);
  const [code, setCode] = useState(subject.code ?? "");
  const [category, setCategory] = useState<SubjectCategory>(subject.category);
  const { busy, error, run } = useSave(onClose);
  const boxes = fieldErrors(error);
  const nameProblem = name.trim() === "" ? "Enter the subject name" : boxes.name;
  const show = useShowProblem();

  return (
    <AppModal
      title={`Change ${subject.name}`}
      icon={Pencil}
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
            onPress={() =>
              name.trim() === ""
                ? show("subject-edit-name")
                : void run(async () => {
                    await update({ id: subject.id, name: name.trim(), code: code.trim(), category }).unwrap();
                    push("success", "Subject saved");
                  })
            }
          >
            Save
          </HeroButton>
        </>
      }
    >
      <Field id="subject-edit-name" label="Subject name" error={nameProblem}>
        <Input id="subject-edit-name" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field id="subject-edit-code" label="Short code" optional hint="For a printed timetable, for example MAT." error={boxes.code}>
        <Input id="subject-edit-code" value={code} maxLength={10} onChange={(e) => setCode(e.target.value)} />
      </Field>
      <Field id="subject-edit-kind" label="Kind of subject">
        <Select id="subject-edit-kind" value={category} options={KINDS} onChange={(v) => setCategory(v as SubjectCategory)} />
      </Field>
      <ModalError message={error && !boxes.name && !boxes.code ? error.message : null} />
    </AppModal>
  );
}

/** The usual subjects as chips: pick the ones the school teaches and add them in one request. */
function UsualSubjects({ have }: { have: Set<string> }) {
  const [quickAdd, { isLoading }] = useQuickAddSubjectsMutation();
  const { push } = useToast();
  const [picked, setPicked] = useState<string[]>([]);
  const [failure, setFailure] = useState<string | null>(null);
  const show = useShowProblem();

  async function add() {
    // Not switched off with nothing ticked (2026-12-24): it says so, brings the words into view and shakes them.
    if (picked.length === 0) {
      setFailure("Tick the subjects to add");
      show("usual-subjects-problem");
      return;
    }
    setFailure(null);
    try {
      const res = await quickAdd(picked).unwrap();
      setPicked([]);
      push("success", `${res.data.created.length} subject${res.data.created.length === 1 ? "" : "s"} added`);
    } catch (err) {
      setFailure(getApiError(err)?.message ?? "Could not add the subjects. Please try again.");
    }
  }

  return (
    <div className="space-y-3">
      <h3 className="text-sm font-bold text-foreground">The usual subjects</h3>
      <div role="group" aria-label="The usual subjects" className="flex flex-wrap gap-2">
        {SUBJECT_PRESETS.map((name) => {
          const added = have.has(keyOf(name));
          const on = picked.includes(name);
          return (
            <button
              key={name}
              type="button"
              aria-pressed={on}
              disabled={added}
              onClick={() => setPicked(on ? picked.filter((p) => p !== name) : [...picked, name])}
              className={cn(
                "inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20 disabled:cursor-default",
                added ? "border-success-line bg-success-soft text-success" : on ? "border-transparent bg-primary-soft text-primary-deep ring-2 ring-inset ring-primary/25" : "border-border bg-surface text-foreground hover:border-primary/50"
              )}
            >
              {(added || on) && <Check className="size-3.5" aria-hidden />}
              {name}
              {added && <span className="sr-only"> (already added)</span>}
            </button>
          );
        })}
      </div>
      {failure && (
        <p id="usual-subjects-problem" tabIndex={-1} role="alert" className="text-sm font-medium text-danger outline-none">
          {failure}
        </p>
      )}
      <Button onClick={add} loading={isLoading}>
        <Plus className="size-4" aria-hidden />
        {picked.length === 0 ? "Add the ticked subjects" : `Add ${picked.length} subject${picked.length === 1 ? "" : "s"}`}
      </Button>
    </div>
  );
}

/** A subject of the school's own: its name, a short code, and whether it has marks. */
function OwnSubject() {
  const [create] = useCreateSubjectMutation();
  const { push } = useToast();
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [category, setCategory] = useState<SubjectCategory>("academic");
  const [tried, setTried] = useState(false);
  const { busy, error, run, clearError } = useSave(() => undefined);
  const boxes = fieldErrors(error);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setTried(true);
    if (name.trim() === "") return;
    void run(async () => {
      await create({ name: name.trim(), ...(code.trim() ? { code: code.trim() } : {}), category }).unwrap();
      setName("");
      setCode("");
      setTried(false);
      push("success", "Subject added");
    });
  }

  return (
    <div className="border-t border-border pt-5">
      <form onSubmit={submit} noValidate className="space-y-3" aria-label="Add your own subject">
        <h3 className="text-sm font-bold text-foreground">A subject of your own</h3>
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_11rem] sm:items-start">
          <Field id="own-subject-name" label="Subject name" error={tried && name.trim() === "" ? "Enter the subject name" : boxes.name}>
            <Input id="own-subject-name" value={name} maxLength={40} onChange={(e) => { setName(e.target.value); clearError(); }} />
          </Field>
          <Field id="own-subject-code" label="Short code" optional error={boxes.code}>
            <Input id="own-subject-code" value={code} maxLength={10} onChange={(e) => { setCode(e.target.value); clearError(); }} />
          </Field>
          <div className="sm:col-span-2">
            <Field id="own-subject-kind" label="Kind of subject">
              <Select id="own-subject-kind" value={category} options={KINDS} onChange={(v) => setCategory(v as SubjectCategory)} />
            </Field>
          </div>
          <div className="flex justify-end sm:col-span-2">
            <Button type="submit" loading={busy}>
              <Plus className="size-4" aria-hidden />
              Add
            </Button>
          </div>
        </div>
        {error && !boxes.name && !boxes.code && <p role="alert" className="text-sm font-medium text-danger">{error.message}</p>}
      </form>
    </div>
  );
}

/** Both ways to add subjects, in one window opened by the page's button. */
function AddSubjectsDialog({ have, onClose }: { have: Set<string>; onClose: () => void }) {
  return (
    <AppModal
      title="Add subjects"
      icon={Plus}
      size="lg"
      wide
      onClose={onClose}
      footer={
        <HeroButton variant="secondary" onPress={onClose}>
          Close
        </HeroButton>
      }
    >
      <div className="space-y-5">
        <UsualSubjects have={have} />
        <OwnSubject />
      </div>
    </AppModal>
  );
}

const rowButton = "flex w-full min-w-0 cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20";

const CARD_TONES = {
  primary: { box: "bg-primary-soft", icon: "bg-surface text-primary" },
  success: { box: "bg-success-soft", icon: "bg-surface text-success" },
  info: { box: "bg-info-soft", icon: "bg-surface text-info" },
  warning: { box: "bg-warning-soft", icon: "bg-surface text-warning" },
};

/** A count over the page that is also a filter: pressing it shows those subjects. */
function CountCard({ label, value, icon: Icon, tone, on, onPress }: { label: string; value: number | null; icon: LucideIcon; tone: keyof typeof CARD_TONES; on: boolean; onPress: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onPress}
      className={cn("flex min-w-0 cursor-pointer items-center gap-4 rounded-2xl border border-transparent p-4 text-left transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20", CARD_TONES[tone].box, on && "ring-2 ring-primary/40")}
    >
      <span className={cn("flex size-12 shrink-0 items-center justify-center rounded-xl", CARD_TONES[tone].icon)}>
        <Icon className="size-6" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold text-foreground-muted">{label}</span>
        <span className="block text-3xl font-bold leading-tight text-foreground">{value === null ? "-" : value.toLocaleString("en-IN")}</span>
      </span>
      <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-surface text-foreground-muted">
        <ArrowRight className="size-4" aria-hidden />
      </span>
    </button>
  );
}

/** "2 classes" with an icon: hover it, tab to it or tap it and the classes are named. */
function TaughtIn({ subject, classNames }: { subject: Subject; classNames: string[] | undefined }) {
  if (subject.sections === 0) return <>No class yet</>;
  // The classes come from the class list; if that could not be read, the count the subject carries is all there is.
  if (!classNames || classNames.length === 0) return <>{`${subject.sections} class${subject.sections === 1 ? "" : "es"}`}</>;
  return (
    <Tooltip delay={100}>
      <Tooltip.Trigger aria-label={`Classes of ${subject.name}`} className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg text-foreground-muted transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30">
        {`${classNames.length} class${classNames.length === 1 ? "" : "es"}`}
        <Info className="size-4" aria-hidden />
      </Tooltip.Trigger>
      <Tooltip.Content className="max-w-64 text-left leading-snug">{classNames.join(", ")}</Tooltip.Content>
    </Tooltip>
  );
}

/** The classes at the left: All subjects first, then each class with how many subjects it studies. */
function ClassList({ classes, picked, total, onPick }: { classes: ClassSubjects[]; picked: string; total: number; onPick: (id: string) => void }) {
  const item = (id: string, label: string, count: number) => (
    <button
      key={id}
      type="button"
      aria-current={picked === id ? "true" : undefined}
      onClick={() => onPick(id)}
      className={cn(rowButton, "shrink-0 lg:shrink", picked === id ? "bg-primary-soft text-primary-deep" : "text-foreground hover:bg-surface-muted")}
    >
      <span className="truncate">{label}</span>
      <span className={cn("min-w-6 rounded-full px-1.5 py-0.5 text-center text-xs font-semibold", picked === id ? "bg-surface text-primary-deep" : "bg-surface-muted text-foreground-muted")}>{count}</span>
    </button>
  );
  return (
    <div className="flex flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-sm lg:sticky lg:top-4 lg:max-h-[calc(100vh-9rem)]">
      <h2 className="flex shrink-0 items-center gap-2 px-4 pb-1 pt-4 text-sm font-bold text-foreground">
        <Filter className="size-4 text-primary" aria-hidden />
        Classes
      </h2>
      <nav aria-label="Classes" className="flex min-h-0 gap-1 overflow-x-auto p-2 [scrollbar-width:thin] lg:flex-1 lg:flex-col lg:overflow-y-auto">
        {item("all", "All subjects", total)}
        {classes.map((c) => item(c.id, c.name, c.subjects.length))}
      </nav>
    </div>
  );
}

/** What one class studies, to look at: the subjects, each once. */
function ClassSubjectList({ klass }: { klass: ClassSubjects }) {
  return (
    <section aria-label={klass.name} className="space-y-3">
      <h2 className="text-section-heading">
        {klass.name} <span className="text-sm font-semibold text-foreground-muted">{klass.subjects.length === 1 ? "1 subject" : `${klass.subjects.length} subjects`}</span>
      </h2>
      {klass.subjects.length === 0 ? (
        <p className="rounded-2xl border border-border bg-surface px-4 py-10 text-center text-sm text-foreground-muted">No subjects for this class yet.</p>
      ) : (
        <Card>
          <ul className="divide-y divide-border">
            {klass.subjects.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-3 px-4 py-3">
                <span className="inline-flex min-w-0 items-center gap-2 text-sm font-semibold text-foreground">
                  <BookOpen className="size-4 shrink-0 text-foreground-muted" aria-hidden />
                  <span className="truncate">{s.name}</span>
                  {s.code && <Badge>{s.code}</Badge>}
                </span>
                <span className="shrink-0 text-sm text-foreground-muted">{kindLabel(s.category)}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </section>
  );
}

/**
 * Manage school > Timetable > Subjects (`/school/timetable/subjects`): the classes at the left, each with the subjects it studies at the
 * right, and **All subjects** (the school's whole list: change, archive). Adding is the button at the top. A subject is never deleted
 * (marks and old timetables point to it): it is archived and can be brought back. A subject typed on a teacher's *Can teach* is added here
 * too, with no class yet; a class's own list is the same subject in any number of classes.
 */
export default function TimetableSubjectsPage() {
  const { push } = useToast();
  // A year that is over is only looked at: the school's subjects are shown, not added, changed or archived (the server refuses it too).
  const readOnly = useReadOnlyYear();
  const [view, setView] = useState<"active" | "archived">("active");
  const res = useGetSubjectsQuery("all");
  const byClass = useGetSubjectsByClassQuery();
  const [picked, setPicked] = useState("all");
  const [adding, setAdding] = useState(false);
  const [q, setQ] = useState("");
  const [kind, setKind] = useState("");
  const [place, setPlace] = useState("");
  const [page, setPage] = useState(1);
  const [update] = useUpdateSubjectMutation();
  const [editing, setEditing] = useState<Subject | null>(null);
  const [archiving, setArchiving] = useState<Subject | null>(null);

  const all = res.data?.data.items ?? [];
  const inView = all.filter((s) => s.isActive === (view === "active"));
  const word = q.trim().toLowerCase();
  const filtered = word !== "" || kind !== "" || place !== "";
  const shown = inView.filter(
    (s) => (kind === "" || s.category === kind) && (place === "" || (place === "none") === (s.sections === 0)) && (word === "" || s.name.toLowerCase().includes(word) || (s.code ?? "").toLowerCase().includes(word))
  );
  const inUse = all.filter((s) => s.isActive);
  const pages = Math.max(1, Math.ceil(shown.length / PAGE));
  const current = Math.min(page, pages);
  const rows = shown.slice((current - 1) * PAGE, current * PAGE);
  const clearFilters = () => {
    setQ("");
    setKind("");
    setPlace("");
    setPage(1);
  };
  /** A count card: back to the whole list of what is in use, with only its own filter on. */
  const show = (own: { kind?: string; place?: string }) => {
    setPicked("all");
    setView("active");
    setQ("");
    setKind(own.kind ?? "");
    setPlace(own.place ?? "");
    setPage(1);
  };
  const have = new Set(all.map((s) => keyOf(s.name)));
  const archivedCount = all.filter((s) => !s.isActive).length;
  const classes = byClass.data?.data.classes ?? [];
  const klass = classes.find((c) => c.id === picked);
  // The classes that study each subject, by subject id.
  const classesOf = new Map<string, string[]>();
  for (const c of classes) for (const s of c.subjects) classesOf.set(s.id, [...(classesOf.get(s.id) ?? []), c.name]);

  return (
    <div className="space-y-6">
      <StudentFormHeader
        title="Subjects"
        crumbs={[{ label: "Dashboard", to: "/dashboard" }, { label: "Class timetables", to: "/school/timetable" }]}
        actions={
          !readOnly && (
            <Button onClick={() => setAdding(true)}>
              <Plus className="size-4" aria-hidden />
              Add subjects
            </Button>
          )
        }
      />

      <section aria-label="Subject counts" className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <CountCard label="Total subjects" value={res.data ? inUse.length : null} icon={BookOpen} tone="primary" on={!klass && !filtered && view === "active"} onPress={() => show({})} />
        <CountCard label="With marks" value={res.data ? inUse.filter((s) => s.category === "academic").length : null} icon={ClipboardCheck} tone="success" on={!klass && kind === "academic" && view === "active"} onPress={() => show({ kind: "academic" })} />
        <CountCard label="Activities" value={res.data ? inUse.filter((s) => s.category === "activity").length : null} icon={Palette} tone="info" on={!klass && kind === "activity" && view === "active"} onPress={() => show({ kind: "activity" })} />
        <CountCard label="In no class" value={res.data ? inUse.filter((s) => s.sections === 0).length : null} icon={BookX} tone="warning" on={!klass && place === "none" && view === "active"} onPress={() => show({ place: "none" })} />
      </section>

      <div className="grid items-start gap-5 lg:grid-cols-[15rem_minmax(0,1fr)]">
        <ClassList classes={classes} picked={klass ? picked : "all"} total={inUse.length} onPick={setPicked} />
        <div className="min-w-0">
          {klass ? (
            <ClassSubjectList klass={klass} />
          ) : (
            <Card role="region" aria-label="All subjects" className="overflow-hidden">
              <div role="search" aria-label="Find subjects" className="flex flex-wrap items-center gap-2.5 border-b border-border p-4">
                <div className="min-w-[14rem] flex-1">
                  <Input aria-label="Search subjects" icon={Search} maxLength={40} placeholder="Search subjects" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
                </div>
                <div className="w-40">
                  <FilterSelect id="subject-filter-kind" name="Kind" all="All kinds" value={kind} options={[{ value: "academic", label: "With marks" }, { value: "activity", label: "Activity, no marks" }]} onChange={(v) => { setKind(v); setPage(1); }} />
                </div>
                <div className="w-40">
                  <FilterSelect id="subject-filter-place" name="Classes" all="All classes" value={place} options={[{ value: "some", label: "In a class" }, { value: "none", label: "In no class" }]} onChange={(v) => { setPlace(v); setPage(1); }} />
                </div>
                <div role="tablist" aria-label="Which subjects to show" className="flex gap-1 rounded-xl border border-border bg-surface p-1">
                  {(["active", "archived"] as const).map((v) => (
                    <button
                      key={v}
                      type="button"
                      role="tab"
                      aria-selected={view === v}
                      onClick={() => { setView(v); setPage(1); }}
                      className={cn("h-8 cursor-pointer rounded-lg px-3 text-sm font-semibold transition-colors", view === v ? "bg-primary text-primary-foreground" : "text-foreground-muted hover:text-foreground")}
                    >
                      {v === "active" ? "In use" : `Archived${archivedCount > 0 ? ` (${archivedCount})` : ""}`}
                    </button>
                  ))}
                </div>
              </div>

              {res.isLoading ? (
                <Skeleton className="m-4 h-40 rounded-2xl" />
              ) : res.error && !res.data ? (
                <div className="flex flex-col items-center gap-3 py-10 text-center">
                  <p className="text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the subjects."}</p>
                  <Button variant="outline" onClick={() => res.refetch()}>
                    Try again
                  </Button>
                </div>
              ) : inView.length === 0 ? (
                <p className="px-4 py-10 text-center text-sm text-foreground-muted">{view === "active" ? "No subjects yet. Use Add subjects." : "No archived subjects."}</p>
              ) : shown.length === 0 ? (
                <div className="flex flex-col items-center gap-3 py-10 text-center">
                  <SearchX className="size-6 text-foreground-muted" aria-hidden />
                  <p className="text-sm font-semibold text-foreground">No subject matches</p>
                  {filtered && (
                    <Button variant="outline" onClick={clearFilters}>
                      Clear filters
                    </Button>
                  )}
                </div>
              ) : (
                <>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[40rem] text-left text-sm">
                      <thead className="bg-primary-soft/60">
                        <tr className="text-xs font-bold uppercase tracking-wider text-foreground-muted">
                          <th scope="col" className="w-12 px-4 py-3">#</th>
                          <th scope="col" className="px-4 py-3">Subject</th>
                          <th scope="col" className="px-4 py-3">Kind</th>
                          <th scope="col" className="px-4 py-3">Taught in</th>
                          <th scope="col" className="px-4 py-3">Status</th>
                          <th scope="col" className="px-4 py-3"><span className="sr-only">Actions</span></th>
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map((s, i) => (
                          <tr key={s.id} className="border-t border-border">
                            <td className="px-4 py-3 text-foreground-muted">{(current - 1) * PAGE + i + 1}</td>
                            <td className="px-4 py-3">
                              <span className="inline-flex items-center gap-2 font-semibold text-foreground">
                                {s.name}
                                {s.code && <Badge>{s.code}</Badge>}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-foreground-muted">{kindLabel(s.category)}</td>
                            <td className="px-4 py-3 text-foreground-muted">
                              <TaughtIn subject={s} classNames={classesOf.get(s.id)} />
                            </td>
                            <td className="px-4 py-3">
                              <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold", s.isActive ? "bg-success-soft text-success" : "bg-surface-muted text-foreground-muted")}>
                                <span className="size-1.5 rounded-full bg-current" aria-hidden />
                                {s.isActive ? "Active" : "Archived"}
                              </span>
                            </td>
                            <td className="px-4 py-3">
                              <div className={readOnly ? "hidden" : "flex justify-end gap-2"}>
                                <Button variant="outline" size="sm" onClick={() => setEditing(s)} aria-label={`Change ${s.name}`}>
                                  <Pencil className="size-4" aria-hidden />
                                  Change
                                </Button>
                                {s.isActive ? (
                                  <Button variant="outline" size="sm" onClick={() => setArchiving(s)} aria-label={`Archive ${s.name}`}>
                                    <Archive className="size-4" aria-hidden />
                                    Archive
                                  </Button>
                                ) : (
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    aria-label={`Bring back ${s.name}`}
                                    onClick={() => void update({ id: s.id, isActive: true }).unwrap().then(() => push("success", `${s.name} is back`), (err) => push("error", getApiError(err)?.message ?? "Could not bring it back."))}
                                  >
                                    <RotateCcw className="size-4" aria-hidden />
                                    Bring back
                                  </Button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="border-t border-border px-4 py-3">
                    <StudentPager page={{ page: current, limit: PAGE, total: shown.length, totalPages: pages, items: rows }} limit={PAGE} onPage={setPage} compact noun="subject" />
                  </div>
                </>
              )}
            </Card>
          )}
        </div>
      </div>

      {adding && <AddSubjectsDialog have={have} onClose={() => setAdding(false)} />}
      {editing && <SubjectDialog subject={editing} onClose={() => setEditing(null)} />}
      {archiving && (
        <ConfirmModal
          title={`Archive ${archiving.name}?`}
          confirmLabel="Archive"
          icon={Archive}
          tone="primary"
          onClose={() => setArchiving(null)}
          onConfirm={async () => {
            await update({ id: archiving.id, isActive: false }).unwrap();
            push("success", `${archiving.name} is archived`);
          }}
        >
          <p>It leaves the lists you pick from. Nothing is deleted, and you can bring it back. A subject a class still studies cannot be archived: take it out of that class first.</p>
        </ConfirmModal>
      )}
    </div>
  );
}
