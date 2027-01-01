import { DAY_NAMES } from "../../constants/timetable";
import { useSetHelperTeacherMutation } from "../../redux/api/timetableApi";
import type { GridCell, GridView, UnitRef } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { dayPlanOf, setDayPlan } from "../../utils/dayPlan";
import type { GridModel } from "../../utils/timetable";
import { ClassTeacherButton } from "../schoolClass/ClassTeacherButton";
import { Badge } from "../ui/Badge";
import { Card } from "../ui/Card";
import { Select, type SelectOption } from "../ui/Select";
import { useToast } from "../ui/toast-context";

const NONE = "none";

/**
 * A Pre-Primary class kept the Mother teacher way (2026-12-03): the mother teacher (the class teacher) and a helper, then one line a day:
 * the day's subject, and another after lunch if wanted. The lines change the same week as the grid, kept with the page's Save; the two
 * teachers are kept as soon as they are chosen.
 */
export function MotherWeek({
  unit,
  view,
  model,
  cells,
  isPast,
  awayOn,
  subjects,
  mother,
  helper,
  onCells,
  onMother,
  onHelper,
}: {
  unit: UnitRef;
  view: GridView;
  model: GridModel;
  cells: GridCell[];
  /** A day whose date is over: its boxes are shut. */
  isPast?: (day: number) => boolean;
  /** Who of the day's teachers is on leave on its date (2026-12-31): "Asha Verma on leave · 1 Jan". */
  awayOn?: (day: number) => string[];
  /** The subjects a day can be given. */
  subjects: SelectOption[];
  mother: { id: string; name: string } | null;
  helper: { id: string; name: string } | null;
  /** The week changed; `subjectIds` are the ones now chosen (a subject new to the class is added to its list). */
  onCells: (cells: GridCell[], subjectIds: string[]) => void;
  onMother: (teacher: { id: string; name: string } | null) => void;
  onHelper: (teacher: { id: string; name: string } | null) => void;
}) {
  const { push } = useToast();
  const [setHelper, { isLoading: savingHelper }] = useSetHelperTeacherMutation();
  const helpers = view.teachers.filter((t) => t.isActive && t.id !== mother?.id).map((t) => ({ value: t.id, label: t.name }));

  async function chooseHelper(value: string) {
    const teacherId = value === NONE || !value ? null : value;
    if (teacherId === (helper?.id ?? null)) return;
    try {
      const { data } = await setHelper({ ...unit, teacherId }).unwrap();
      onHelper(data.helper);
      push("success", data.helper ? `${data.helper.name} is the helper teacher of ${view.unit.label}` : `${view.unit.label} has no helper teacher now`);
    } catch (err) {
      const e = getApiError(err);
      push("error", (Array.isArray(e?.details) ? (e.details as { message?: string }[])[0]?.message : undefined) ?? e?.message ?? "Could not save the helper teacher. Please try again.");
    }
  }

  const change = (day: number, first: string, second: string) => {
    if (!mother) return;
    onCells(setDayPlan(model, cells, day, first, second, mother.id), [first, second].filter(Boolean));
  };

  return (
    <Card className="divide-y divide-border">
      <div className="flex flex-wrap items-end gap-4 px-5 py-4">
        <div className="space-y-1">
          <p className="text-xs font-semibold text-foreground-muted">Mother teacher</p>
          <ClassTeacherButton classId={unit.classId} sectionId={unit.sectionId} label={view.unit.label} current={mother} look="button" onAssigned={onMother} />
        </div>
        {mother && (
          <div className="w-64 max-w-full space-y-1">
            <p className="text-xs font-semibold text-foreground-muted">Helper teacher</p>
            <Select aria-label="Helper teacher" value={helper?.id ?? NONE} onChange={(v) => void chooseHelper(v)} disabled={savingHelper} options={[{ value: NONE, label: "No helper" }, ...helpers]} />
          </div>
        )}
      </div>
      {!mother ? (
        <p className="px-5 py-6 text-center text-sm font-semibold text-foreground-muted">Choose the mother teacher first.</p>
      ) : (
        view.days.map(({ day }) => {
          const row = dayPlanOf(model, cells, day);
          return (
            <div key={day} className="flex flex-wrap items-center gap-3 px-5 py-3">
              <p className="w-28 text-sm font-bold text-foreground">{DAY_NAMES[day]}</p>
              <div className="w-60 max-w-full">
                <Select
                  aria-label={`${DAY_NAMES[day]} subject`}
                  value={row.first || (row.mixed ? "" : NONE)}
                  placeholder="Several subjects"
                  disabled={isPast?.(day)}
                  onChange={(v) => change(day, v === NONE ? "" : v, row.second)}
                  options={[{ value: NONE, label: "No subject" }, ...subjects]}
                />
              </div>
              {row.first && (
                <div className="w-60 max-w-full">
                  <Select
                    aria-label={`${DAY_NAMES[day]} after lunch`}
                    value={row.second || NONE}
                    disabled={isPast?.(day)}
                    onChange={(v) => change(day, row.first, v === NONE ? "" : v)}
                    options={[{ value: NONE, label: "Same all day" }, ...subjects.filter((s) => s.value !== row.first)]}
                  />
                </div>
              )}
              {awayOn?.(day).map((words) => (
                <Badge key={words} tone="warning">
                  {words}
                </Badge>
              ))}
            </div>
          );
        })
      )}
    </Card>
  );
}
