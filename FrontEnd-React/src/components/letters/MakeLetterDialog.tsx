import { useState } from "react";
import { FilePen, RotateCcw, Send } from "lucide-react";
import { LETTER_NAMES, MAX_LETTER_BODY, MAX_LETTER_LINE, MAX_POST } from "../../constants/letters";
import { useMakeLetterMutation } from "../../redux/api/lettersApi";
import type { Letter, LetterKind, LetterPerson, LetterWording } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { fillLetter, letterWords } from "../../utils/letters";
import { todayInIndia } from "../../utils/students";
import { AppModal, ModalError } from "../ui/AppModal";
import { Button } from "../ui/Button";
import { DateBox } from "../ui/DateBox";
import { Field } from "../ui/Field";
import { Input, Textarea } from "../ui/Input";
import { useToast } from "../ui/toast-context";

type Boxes = { post: string; joiningDate: string; lastDay: string; salary: string; probation: string; timing: string };
type Problems = Partial<Record<keyof Boxes | "body", string>>;

/**
 * Make a letter for one person: the post and the days from their record (a salary, probation and timing for a joining letter, each left out of the
 * letter when empty), and the selected template filled with them. The text can be changed for this person; from then on the boxes no longer rewrite it
 * until "Fill again from the template". A joining letter of a person with a login reaches it ("Send letter").
 */
export function MakeLetterDialog({
  kind,
  person,
  schoolName,
  template,
  onClose,
  onMade,
}: {
  kind: LetterKind;
  person: LetterPerson;
  schoolName: string;
  template: LetterWording;
  onClose: () => void;
  onMade: (letter: Letter) => void;
}) {
  const joining = kind === "joining";
  const [boxes, setBoxes] = useState<Boxes>({
    post: person.post,
    joiningDate: person.joiningDate ?? "",
    lastDay: joining ? "" : todayInIndia(),
    salary: "",
    probation: "",
    timing: "",
  });
  /** The letter as the person rewrote it; null while it follows the template and the boxes. */
  const [own, setOwn] = useState<string | null>(null);
  const [problems, setProblems] = useState<Problems>({});
  const [refused, setRefused] = useState<string | null>(null);
  const [make, making] = useMakeLetterMutation();
  const { push } = useToast();

  const body = own ?? fillLetter(template.body, letterWords(person, schoolName, boxes));
  const set = (key: keyof Boxes, value: string) => {
    setBoxes((b) => ({ ...b, [key]: value }));
    setProblems((p) => ({ ...p, [key]: undefined, body: undefined }));
  };
  const action = joining && person.hasLogin ? "Send letter" : "Make letter";

  async function submit() {
    const found: Problems = {};
    if (!boxes.post.trim()) found.post = "Enter the post";
    if (!boxes.joiningDate) found.joiningDate = "Enter the joining date";
    if (!joining) {
      if (!boxes.lastDay) found.lastDay = "Enter the last working day";
      else if (boxes.lastDay > todayInIndia()) found.lastDay = "The last working day cannot be in the future";
      else if (boxes.joiningDate && boxes.lastDay < boxes.joiningDate) found.lastDay = "The last working day cannot be before the joining date";
    }
    if (!body.trim()) found.body = "Write the letter";
    setProblems(found);
    setRefused(null);
    if (Object.keys(found).length > 0) return;
    try {
      const made = await make({
        type: person.type,
        personId: person.id,
        letter: {
          kind,
          post: boxes.post.trim(),
          joiningDate: boxes.joiningDate,
          ...(joining ? { salary: boxes.salary.trim(), probation: boxes.probation.trim(), timing: boxes.timing.trim() } : { lastDay: boxes.lastDay }),
          body: body.trim(),
        },
      }).unwrap();
      push("success", joining && person.hasLogin ? `Letter sent to ${person.name}` : `${made.data.number} made`);
      onMade(made.data);
    } catch (err) {
      const said = getApiError(err);
      const fields = Object.fromEntries((Array.isArray(said?.details) ? (said.details as { path: string; message: string }[]) : []).map((d) => [d.path, d.message])) as Problems;
      setProblems(fields);
      setRefused(Object.keys(fields).length > 0 ? null : (said?.message ?? "Could not make the letter. Please try again."));
    }
  }

  const text = (key: "salary" | "probation" | "timing", label: string, placeholder: string) => (
    <Field id={`letter-${key}`} label={label} optional error={problems[key]}>
      <Input id={`letter-${key}`} value={boxes[key]} maxLength={MAX_LETTER_LINE} placeholder={placeholder} onChange={(e) => set(key, e.target.value)} />
    </Field>
  );

  return (
    <AppModal
      title={`${LETTER_NAMES[kind]} for ${person.name}`}
      icon={FilePen}
      size="lg"
      wide
      busy={making.isLoading}
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={making.isLoading}>
            Cancel
          </Button>
          <Button onClick={() => void submit()} loading={making.isLoading}>
            <Send className="size-4" aria-hidden />
            {action}
          </Button>
        </>
      }
    >
      {/* The boxes at the left, the letter they fill at the right, so both are seen together. */}
      <div className="grid gap-5 md:grid-cols-[15rem_minmax(0,1fr)]">
        <div className="space-y-3">
          <Field id="letter-post" label="Post" error={problems.post}>
            <Input id="letter-post" value={boxes.post} maxLength={MAX_POST} aria-invalid={!!problems.post} onChange={(e) => set("post", e.target.value)} />
          </Field>
          <Field id="letter-joining" label="Joining date" error={problems.joiningDate}>
            <DateBox compact id="letter-joining" label="Joining date" value={boxes.joiningDate} invalid={!!problems.joiningDate} onChange={(day) => set("joiningDate", day)} />
          </Field>
          {joining ? (
            <>
              {text("salary", "Salary", "Rs. 25,000 per month")}
              {text("probation", "Probation period", "6 months")}
              {text("timing", "School timing", "8:00 AM to 2:00 PM")}
            </>
          ) : (
            <Field id="letter-last" label="Last working day" error={problems.lastDay}>
              <DateBox compact id="letter-last" label="Last working day" value={boxes.lastDay} max={todayInIndia()} invalid={!!problems.lastDay} onChange={(day) => set("lastDay", day)} />
            </Field>
          )}
        </div>

        <div className="flex min-w-0 flex-col">
          <Field id="letter-body" label="Letter" error={problems.body}>
            <Textarea id="letter-body" value={body} rows={15} maxLength={MAX_LETTER_BODY} aria-invalid={!!problems.body} className="leading-relaxed" onChange={(e) => (setOwn(e.target.value), setProblems((p) => ({ ...p, body: undefined })))} />
          </Field>
          <div className="mt-1.5 flex min-h-9 flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold text-foreground-muted">Template: {template.name}</p>
            {own !== null && (
              <Button variant="ghost" size="sm" onClick={() => setOwn(null)}>
                <RotateCcw className="size-3.5" aria-hidden />
                Fill again from the template
              </Button>
            )}
          </div>
        </div>
      </div>
      <ModalError message={refused} />
    </AppModal>
  );
}
