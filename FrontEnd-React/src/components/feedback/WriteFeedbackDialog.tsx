import { useState } from "react";
import { MessageSquarePlus, Search } from "lucide-react";
import { useGetStructureQuery } from "../../redux/api/academicsApi";
import { useAddSchoolFeedbackMutation, useGetFeedbackTeachersQuery } from "../../redux/api/classroomApi";
import { useGetStudentsQuery } from "../../redux/api/studentsApi";
import { useDebouncedValue } from "../../hooks/useDebouncedValue";
import { getApiError } from "../../utils/apiErrors";
import { feedbackSentTo, parentLine } from "../../utils/feedback";
import { placeLabel } from "../../utils/students";
import { AppModal, CancelButton, ModalError } from "../ui/AppModal";
import { Button } from "../ui/Button";
import { Field } from "../ui/Field";
import { Input, Textarea } from "../ui/Input";
import { MultiSelect, Select } from "../ui/Select";

/** How many children the list shows at once (the server's most): a class or a word narrows it. */
const SHOWN = 50;
import { useToast } from "../ui/toast-context";
import { StudentTags } from "../students/StudentTags";

const MAX_FEEDBACK = 1000;

/**
 * The school writes feedback about a child (2026-12-30, the owner: "admin bhi feedback de paye ... uss class k teacher ko uss bacche ka feedback
 * mille"). Opened from a student's page the child is known; from the Feedback Inbox the children are listed at once (2026-12-30, the owner: no blank
 * window), all classes or the class chosen, and the search finds a name or an admission number in it. Save says
 * which class teacher it went to. "Also send to" adds some of the child's subject teachers (2026-12-30); the class teacher always reads it.
 */
export function WriteFeedbackDialog({ student, onClose }: { student?: { id: string; name: string }; onClose: () => void }) {
  const [chosen, setChosen] = useState(student ?? null);
  const [search, setSearch] = useState("");
  const [text, setText] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [save, saving] = useAddSchoolFeedbackMutation();
  const { push } = useToast();
  // The children of the class chosen (or of all), and of the word typed: one request once the typing stops.
  const [classId, setClassId] = useState("");
  const structure = useGetStructureQuery(undefined, { skip: !!student });
  const classOptions = [{ value: "", label: "All classes" }, ...[...(structure.data?.data.classes ?? [])].sort((a, b) => a.order - b.order).map((c) => ({ value: c.id, label: c.name }))];
  const typed = useDebouncedValue(search.trim(), 300);
  const found = useGetStudentsQuery({ ...(typed ? { q: typed } : {}), ...(classId ? { classId } : {}), limit: SHOWN }, { skip: !!chosen });
  // A child with a class this year: the note goes to that class's teacher.
  const rows = found.data?.data.items.filter((s) => s.status === "active" && !!s.place) ?? [];
  const total = found.data?.data.total ?? 0;
  // The child's class teacher and subject teachers, read once the child is chosen.
  const people = useGetFeedbackTeachersQuery(chosen?.id ?? "", { skip: !chosen });
  const crew = people.data?.data;
  const [also, setAlso] = useState<string[]>([]);

  async function send() {
    setProblem(null);
    if (!chosen) return setProblem("Choose the child");
    if (!text.trim()) return setProblem("Write the feedback");
    try {
      const res = await save({ studentId: chosen.id, text: text.trim(), ...(also.length > 0 ? { alsoTeachers: also } : {}) }).unwrap();
      push("success", feedbackSentTo(res.data.classTeachers, res.data.sharedWith ?? []));
      onClose();
    } catch (err) {
      setProblem(getApiError(err)?.message ?? "Could not save. Please try again.");
    }
  }

  return (
    <AppModal
      title="Write feedback"
      icon={MessageSquarePlus}
      busy={saving.isLoading}
      onClose={onClose}
      footer={
        <div className="flex w-full justify-end gap-2">
          <CancelButton onClose={onClose} disabled={saving.isLoading} />
          <Button onClick={() => void send()} loading={saving.isLoading}>
            Save feedback
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        {chosen ? (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface-muted px-4 py-3">
            <p className="text-sm font-semibold text-foreground">{chosen.name}</p>
            {!student && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setChosen(null);
                  setAlso([]);
                }}
              >
                Change
              </Button>
            )}
          </div>
        ) : (
          <Field id="fb-student" label="Child">
            <div className="space-y-2">
              <Select aria-label="Class" value={classId} options={classOptions} onChange={setClassId} />
              <span className="relative block">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-foreground-muted" aria-hidden />
                <Input id="fb-student" type="search" autoFocus placeholder="Name or admission no." className="pl-9" value={search} onChange={(e) => setSearch(e.target.value)} />
              </span>
            </div>
            <ul className="mt-2 max-h-72 space-y-1 overflow-auto" aria-label="Children found">
              {found.isFetching && rows.length === 0 ? (
                <li className="px-3 py-2 text-sm text-foreground-muted">Looking...</li>
              ) : rows.length === 0 ? (
                <li className="px-3 py-2 text-sm text-foreground-muted">{typed ? "No child found." : "No students here."}</li>
              ) : (
                rows.map((s) => (
                  <li key={s.id}>
                    <button
                      type="button"
                      onClick={() => setChosen({ id: s.id, name: s.name })}
                      className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm hover:bg-surface-muted"
                    >
                      <span className="min-w-0">
                        <span className="block font-semibold text-foreground">{s.name}<StudentTags id={s.id} /></span>
                        {parentLine(s) && <span className="block text-xs text-foreground-secondary">{parentLine(s)}</span>}
                      </span>
                      <span className="shrink-0 text-right text-xs text-foreground-muted">{`${placeLabel(s.place)} · ${s.admissionNumber}`}</span>
                    </button>
                  </li>
                ))
              )}
            </ul>
            {total > SHOWN && <p className="mt-1 text-xs text-foreground-muted">{`The first ${SHOWN} of ${total}: choose a class or search to find the child.`}</p>}
          </Field>
        )}
        {chosen && crew && (
          <div className="space-y-3">
            <p className="text-sm text-foreground-secondary">
              {crew.classTeacher ? (
                <>
                  Goes to <strong className="text-foreground">{crew.classTeacher.name}</strong> (class teacher).
                </>
              ) : (
                "This class has no class teacher yet."
              )}
            </p>
            {crew.teachers.length > 0 && (
              <Field id="fb-also" label="Also send to" optional>
                <MultiSelect
                  id="fb-also"
                  value={also}
                  placeholder="No other teacher"
                  options={crew.teachers.map((t) => ({ value: t.id, label: t.subjects.length ? `${t.name} (${t.subjects.join(", ")})` : t.name }))}
                  onChange={setAlso}
                />
              </Field>
            )}
          </div>
        )}
        <Field id="fb-text" label="Feedback">
          <Textarea id="fb-text" rows={4} value={text} onChange={(e) => setText(e.target.value)} maxLength={MAX_FEEDBACK} />
        </Field>
      </div>
      <ModalError message={problem} />
    </AppModal>
  );
}
