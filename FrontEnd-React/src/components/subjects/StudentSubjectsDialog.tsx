import { useState } from "react";
import { BookOpenCheck } from "lucide-react";
import { useGetSubjectChoicesQuery, useSaveSubjectChoicesMutation } from "../../redux/api/timetableApi";
import type { SubjectChoices } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { cn } from "../../utils/helpers";
import { RESULT_TABLE } from "../../utils/exams";
import { ALL, NONE, NOT_CHOSEN, changedOf, groupValue, saidOf, splitSubjects, takesSingle, withGroup, withSingle, type ChoiceGroup, type Said } from "../../utils/subjectChoice";
import { AppModal, CancelButton } from "../ui/AppModal";
import { Button } from "../ui/Button";
import { Select } from "../ui/Select";
import { Skeleton } from "../ui/Skeleton";
import { useToast } from "../ui/toast-context";
import { StudentTags } from "../students/StudentTags";

/**
 * Which child takes which subject (2026-12-22): a row per child, a dropdown per choice ("Third language"), a tick per subject only some
 * take. What is picked here decides who is on each marks sheet, report card and admit card.
 */
export function StudentSubjectsDialog({ classId, sectionId, label, onClose }: { classId: string; sectionId: string | null; label: string; onClose: () => void }) {
  const res = useGetSubjectChoicesQuery({ classId, sectionId }, { refetchOnMountOrArgChange: true });
  const data = res.currentData?.data;
  if (data) return <Choices data={data} label={label} onClose={onClose} />;
  return (
    <AppModal title={`Student subjects · ${label}`} icon={BookOpenCheck} size="lg" onClose={onClose}>
      {res.error && !res.isFetching ? <p className="py-6 text-center text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the subjects."}</p> : <Skeleton className="h-48 rounded-2xl" />}
    </AppModal>
  );
}

const groupOptions = (group: ChoiceGroup) => [
  { value: NOT_CHOSEN, label: "Not chosen yet" },
  ...group.members.map((m) => ({ value: m.id, label: m.name })),
  { value: ALL, label: group.members.length === 2 ? "Both" : "All of them" },
  { value: NONE, label: "None" },
];

function Choices({ data, label, onClose }: { data: SubjectChoices; label: string; onClose: () => void }) {
  const [save, saving] = useSaveSubjectChoicesMutation();
  const toast = useToast();
  const [draft, setDraft] = useState<Record<string, Said>>({});
  /** Subjects the person asked for a column of, on top of the ones somebody already does not take. */
  const [added, setAdded] = useState<string[]>([]);
  const [failed, setFailed] = useState<string | null>(null);
  const { groups, single } = splitSubjects(data.subjects);
  const said = (id: string) => draft[id] ?? saidOf(data.students.find((s) => s.id === id)!);
  const columns = single.filter((s) => added.includes(s.id) || data.students.some((c) => c.notTaking.includes(s.id)));
  const changed = changedOf(data.students, draft);
  const off = !data.canWrite || saving.isLoading;

  const put = (next: Record<string, Said>) => {
    setDraft((all) => ({ ...all, ...next }));
    setFailed(null);
  };
  const everyChild = (make: (s: Said) => Said) => put(Object.fromEntries(data.students.map((s) => [s.id, make(said(s.id))])));

  async function saveNow() {
    setFailed(null);
    try {
      await save({ classId: data.classId, sectionId: data.sectionId, students: changed }).unwrap();
      toast.push("success", `Subjects of ${label} are saved.`);
      onClose();
    } catch (err) {
      const e = getApiError(err);
      const detail = Array.isArray(e?.details) ? (e.details as { message?: string }[])[0]?.message : undefined;
      setFailed(detail ?? e?.message ?? "Could not save the subjects. Please try again.");
    }
  }

  const empty = data.subjects.length === 0 ? "Set what this class studies first, on its Timetable & teachers page." : data.students.length === 0 ? "No student is in this class yet." : null;
  const nothing = !empty && groups.length === 0 && columns.length === 0;

  return (
    <AppModal
      title={`Student subjects · ${label}`}
      icon={BookOpenCheck}
      size="cover"
      busy={saving.isLoading}
      onClose={onClose}
      footer={
        <>
          {failed && (
            <p role="alert" className="mr-auto text-sm font-semibold text-danger">
              {failed}
            </p>
          )}
          <CancelButton onClose={onClose} disabled={saving.isLoading}>{data.canWrite ? "Cancel" : "Close"}</CancelButton>
          {data.canWrite && (
            <Button onClick={saveNow} loading={saving.isLoading} disabled={changed.length === 0}>
              Save
            </Button>
          )}
        </>
      }
    >
      {empty ? (
        <p className="py-8 text-center text-sm font-semibold text-foreground-muted">{empty}</p>
      ) : (
        <>
          <p className="text-sm text-foreground-muted">Every child takes every subject of the class unless said here. Marks already entered are never removed.</p>
          {single.length > 0 && (
            <div role="group" aria-label="Subjects only some children take" className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold text-foreground">Not for everyone:</span>
              {single.map((s) => {
                const on = columns.some((c) => c.id === s.id);
                // A column somebody already differs in stays: hiding it would hide what was said.
                const fixed = data.students.some((c) => c.notTaking.includes(s.id) || !takesSingle(said(c.id), s.id));
                return (
                  <button
                    key={s.id}
                    type="button"
                    aria-pressed={on}
                    disabled={!data.canWrite || (on && fixed)}
                    onClick={() => setAdded((all) => (all.includes(s.id) ? all.filter((id) => id !== s.id) : [...all, s.id]))}
                    className={cn(
                      "rounded-full border px-3 py-1 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20 disabled:cursor-default",
                      on ? "border-primary bg-primary-soft text-primary-deep" : "border-border bg-surface text-foreground-muted hover:border-primary/40"
                    )}
                  >
                    {s.name}
                  </button>
                );
              })}
            </div>
          )}
          {nothing ? (
            <p className="py-8 text-center text-sm font-semibold text-foreground-muted">Everyone takes every subject. Pick above a subject only some children take.</p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-border">
              <table aria-label={`Subjects of each student of ${label}`} className={RESULT_TABLE}>
                <thead className="bg-surface-muted/50 text-left text-xs font-bold uppercase tracking-wide text-foreground-muted">
                  <tr className="align-bottom">
                    <th scope="col" className="hidden w-20 px-4 py-3 sm:table-cell">Roll no.</th>
                    <th scope="col" className="min-w-32 px-4 py-3 sm:min-w-44">Student</th>
                    {groups.map((g) => (
                      <th key={g.name} scope="col" className="min-w-48 px-4 py-3">
                        <span className="block">{g.name}</span>
                        {data.canWrite && (
                          // Fills only the children whose choice is still open: a choice already made is never changed from here.
                          <Select
                            aria-label={`Choose ${g.name} for those not chosen`}
                            className="mt-1 normal-case"
                            value=""
                            placeholder="Set the rest to…"
                            disabled={saving.isLoading}
                            onChange={(value) =>
                              put(Object.fromEntries(data.students.filter((s) => groupValue(said(s.id), g.members) === NOT_CHOSEN).map((s) => [s.id, withGroup(said(s.id), g.members, value)])))
                            }
                            options={g.members.map((m) => ({ value: m.id, label: m.name }))}
                          />
                        )}
                      </th>
                    ))}
                    {columns.map((c) => (
                      <th key={c.id} scope="col" className="min-w-32 px-4 py-3">
                        <span className="block">{c.name}</span>
                        {data.canWrite && (
                          <span className="mt-1 flex gap-2 text-xs font-semibold normal-case">
                            <button type="button" className="text-primary hover:underline" aria-label={`Everyone takes ${c.name}`} onClick={() => everyChild((s) => withSingle(s, c.id, true))}>
                              All
                            </button>
                            <button type="button" className="text-primary hover:underline" aria-label={`Nobody takes ${c.name}`} onClick={() => everyChild((s) => withSingle(s, c.id, false))}>
                              None
                            </button>
                          </span>
                        )}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.students.map((child) => (
                    <tr key={child.id}>
                      <td className="hidden px-4 py-2 font-semibold text-foreground sm:table-cell">{child.rollNumber ?? "–"}</td>
                      <td className="px-4 py-2">
                        <span className="block font-semibold text-foreground">{child.name}<StudentTags id={child.id} /></span>
                        <span className="block text-xs text-foreground-muted">{child.admissionNumber}</span>
                      </td>
                      {groups.map((g) => (
                        <td key={g.name} className="px-4 py-2">
                          <Select
                            aria-label={`${g.name} of ${child.name}`}
                            value={groupValue(said(child.id), g.members)}
                            disabled={off}
                            onChange={(value) => put({ [child.id]: withGroup(said(child.id), g.members, value) })}
                            options={groupOptions(g)}
                          />
                        </td>
                      ))}
                      {columns.map((c) => (
                        <td key={c.id} className="px-4 py-2">
                          <label className="inline-flex items-center gap-2 text-sm text-foreground">
                            <input
                              type="checkbox"
                              className="size-4 accent-primary"
                              aria-label={`${child.name} takes ${c.name}`}
                              checked={takesSingle(said(child.id), c.id)}
                              disabled={off}
                              onChange={(e) => put({ [child.id]: withSingle(said(child.id), c.id, e.target.checked) })}
                            />
                            Takes
                          </label>
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </AppModal>
  );
}
