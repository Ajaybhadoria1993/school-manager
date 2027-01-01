import { useState } from "react";
import { Award, Plus, RotateCcw, Trash2 } from "lucide-react";
import { Button as HeroButton } from "@heroui/react";
import { MAX_GRADES, USUAL_GRADES, USUAL_PASS } from "../../constants/grading";
import { useGetDocumentSettingsQuery, useSaveDocumentSettingsMutation } from "../../redux/api/documentsApi";
import type { DocumentSettings } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { bandsOf, endOf, gradeProblem, gradeText, inOrder, rowsOf, startProblem, type GradeRow } from "../../utils/grading";
import { useSave } from "../classes/useSave";
import { AppModal, CancelButton, ModalError } from "../ui/AppModal";
import { Button } from "../ui/Button";
import { Input } from "../ui/Input";
import { Skeleton } from "../ui/Skeleton";
import { useToast } from "../ui/toast-context";

const TITLE = "Grading system";
const digits = (text: string) => text.replace(/\D/g, "").slice(0, 3);
const th = "px-2 pb-1 text-left text-xs font-semibold text-foreground-muted";

/**
 * Exam timetable > Grading system (2027-01-01, the owner; it was Documents > Grading): which grade is for how many per cent, and the pass mark. Only
 * where a grade starts is written; where it ends follows the one above, so there is never a gap. Grades are capital letters, three at most.
 */
export function GradingDialog({ onClose }: { onClose: () => void }) {
  const res = useGetDocumentSettingsQuery();
  const saved = res.data?.data;
  if (saved) return <Form saved={saved} onClose={onClose} />;
  return (
    <AppModal title={TITLE} icon={Award} size="lg" inlineHeader asks={false} onClose={onClose}>
      {res.error ? <p className="py-8 text-center text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the grades."}</p> : <Skeleton className="h-64 rounded-2xl" aria-busy="true" />}
    </AppModal>
  );
}

function Form({ saved, onClose }: { saved: DocumentSettings; onClose: () => void }) {
  const [rows, setRows] = useState<GradeRow[]>(() => rowsOf(saved.gradeBands));
  const [pass, setPass] = useState(String(saved.passPercent));
  const [tried, setTried] = useState(false);
  const [save] = useSaveDocumentSettingsMutation();
  const { push } = useToast();
  const { busy, error, run } = useSave(onClose);

  const set = (key: number, next: Partial<GradeRow>) => setRows((now) => now.map((r) => (r.key === key ? { ...r, ...next } : r)));
  const passProblem = Number(pass) >= 1 && Number(pass) <= 100 ? undefined : "1 to 100";
  const usual = JSON.stringify(bandsOf(rows)) === JSON.stringify(USUAL_GRADES) && Number(pass) === USUAL_PASS;

  const submit = () => {
    setTried(true);
    if (passProblem || rows.some((_, i) => startProblem(rows, i) ?? gradeProblem(rows, i))) return;
    void run(async () => {
      await save({ passPercent: Number(pass), gradeBands: bandsOf(rows) }).unwrap();
      push("success", "The grades are saved.");
    });
  };

  return (
    <AppModal
      title={TITLE}
      icon={Award}
      size="lg"
      inlineHeader
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <CancelButton look="secondary" onClose={onClose} disabled={busy} />
          <HeroButton variant="primary" onPress={submit} isPending={busy}>
            Save
          </HeroButton>
        </>
      }
    >
      <table aria-label="Grades" className="w-full table-fixed">
        <thead>
          <tr>
            <th scope="col" className={th}>From (%)</th>
            <th scope="col" className={th}>To (%)</th>
            <th scope="col" className={th}>Grade</th>
            <th scope="col" className="w-12">
              <span className="sr-only">Remove</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => {
            const last = i === rows.length - 1;
            const start = tried ? startProblem(rows, i) : undefined;
            const name = tried ? gradeProblem(rows, i) : undefined;
            return (
              <tr key={r.key} className="align-top">
                <td className="p-1">
                  <Input aria-label={`Grade ${i + 1} from`} inputMode="numeric" disabled={last} value={r.min} aria-invalid={!!start || undefined} onChange={(e) => set(r.key, { min: digits(e.target.value) })} onBlur={() => setRows(inOrder)} />
                  {start && <p className="mt-1 px-1 text-xs font-medium text-danger">{start}</p>}
                </td>
                <td className="p-1">
                  <output aria-label={`Grade ${i + 1} to`} className="flex h-10 items-center rounded-xl bg-surface-muted px-3.5 text-sm text-foreground">
                    {r.min === "" || endOf(rows, i) < Number(r.min) ? "–" : endOf(rows, i)}
                  </output>
                </td>
                <td className="p-1">
                  <Input aria-label={`Grade ${i + 1}`} autoCapitalize="characters" autoComplete="off" className="font-semibold" value={r.grade} aria-invalid={!!name || undefined} onChange={(e) => set(r.key, { grade: gradeText(e.target.value) })} />
                  {name && <p className="mt-1 px-1 text-xs font-medium text-danger">{name}</p>}
                </td>
                <td className="p-1">
                  <button
                    type="button"
                    aria-label={`Remove ${r.grade || `grade ${i + 1}`}`}
                    title="Remove"
                    disabled={rows.length <= 2}
                    className="inline-flex size-10 cursor-pointer items-center justify-center rounded-full text-danger transition-colors hover:bg-danger-soft focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20 disabled:cursor-not-allowed disabled:opacity-40"
                    onClick={() => setRows((now) => inOrder(now.filter((x) => x.key !== r.key)))}
                  >
                    <Trash2 className="size-4" aria-hidden />
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="flex flex-wrap items-center gap-2 px-1">
        {rows.length < MAX_GRADES && (
          <Button size="sm" variant="outline" onClick={() => setRows((now) => [...now.slice(0, -1), { key: Math.max(...now.map((r) => r.key)) + 1, min: "", grade: "" }, ...now.slice(-1)])}>
            <Plus className="size-4" aria-hidden />
            Add grade
          </Button>
        )}
        {!usual && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setRows(rowsOf(USUAL_GRADES));
              setPass(String(USUAL_PASS));
              setTried(false);
            }}
          >
            <RotateCcw className="size-4" aria-hidden />
            Back to the usual grades
          </Button>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-3 px-1">
        <label htmlFor="grading-pass" className="text-sm font-semibold text-foreground">Pass mark (%)</label>
        <Input id="grading-pass" inputMode="numeric" className="w-20" value={pass} aria-invalid={(tried && !!passProblem) || undefined} onChange={(e) => setPass(digits(e.target.value))} />
        {tried && passProblem && <p className="text-xs font-medium text-danger">{passProblem}</p>}
      </div>
      <ModalError message={error?.message ?? null} />
    </AppModal>
  );
}
