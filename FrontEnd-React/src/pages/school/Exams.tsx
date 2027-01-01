import { useState, type ReactNode } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router";
import { Archive, ArchiveRestore, CalendarDays, CalendarPlus, ClipboardList, Clock3, Pencil, UsersRound } from "lucide-react";
import { Button as HeroButton } from "@heroui/react";
import { useGetExamsQuery, useSetExamActiveMutation } from "../../redux/api/examsApi";
import type { Exam, ExamStatus } from "../../types";
import { useReadOnlyYear } from "../../hooks/useReadOnlyYear";
import { getApiError } from "../../utils/apiErrors";
import { clock12, examDays } from "../../utils/exams";
import { cn } from "../../utils/helpers";
import { ExamDialog } from "../../components/exams/ExamDialog";
import { ExamWorkspace } from "../../components/exams/ExamWorkspace";
import { INACTIVE_LOOK, STATUS_LOOK, classesText, papersText } from "../../components/exams/look";
import { StudentFormHeader } from "../../components/students/StudentFormHeader";
import { AppModal } from "../../components/ui/AppModal";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { PageTabs } from "../../components/ui/PageTabs";
import { useResultModal } from "../../components/ui/ResultModal";
import { Skeleton } from "../../components/ui/Skeleton";
import { TabPanel } from "../../components/ui/TabPanel";

type Tab = "exams" | "students" | "rooms";

type Show = "all" | ExamStatus | "inactive";
const SHOWS: { value: Show; label: string }[] = [
  { value: "all", label: "All" },
  { value: "running", label: "Running" },
  { value: "upcoming", label: "Upcoming" },
  { value: "over", label: "Over" },
];
/** Offered only when the school has made an exam inactive. */
const INACTIVE: { value: Show; label: string } = { value: "inactive", label: "Inactive" };

/**
 * One exam's card (2026-12-09, the user: no page inside the card, the same things are on the Exam timetable): what it is, whom it is for, the days,
 * and at the bottom the pencil (change the exam) and Make inactive (an exam is never deleted: its papers and marks stay; Make active brings it back).
 * Once a paper is over the exam cannot be made inactive, and an exam that is over is only read.
 */
function ExamCard({ exam: e, editable, onChange, onSwitch }: { exam: Exam; editable: boolean; onChange: (exam: Exam) => void; onSwitch: (exam: Exam) => void }) {
  const inactive = e.active === false;
  const look = inactive ? INACTIVE_LOOK : STATUS_LOOK[e.status];
  return (
    <article aria-label={e.name} className="flex flex-col rounded-2xl border border-border bg-surface p-5 shadow-card">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-wide text-primary-deep">{e.typeLabel}</p>
          <h3 className="text-section-heading mt-1 truncate">{e.name}</h3>
        </div>
        <Badge tone={look.tone}>{look.label}</Badge>
      </div>
      {e.audience && (
        <p className="mt-3 flex items-center gap-2 text-sm text-foreground">
          <UsersRound className="size-4 shrink-0 text-foreground-muted" aria-hidden />
          <span className="truncate">{e.audience.label}</span>
        </p>
      )}
      <p className={cn("flex items-center gap-2 text-sm text-foreground", e.audience ? "mt-1.5" : "mt-3")}>
        <CalendarDays className="size-4 shrink-0 text-foreground-muted" aria-hidden />
        {examDays(e.startDate, e.endDate)}
      </p>
      {e.full && e.schoolHours && (
        <p className="mt-1.5 flex items-center gap-2 text-sm text-foreground">
          <Clock3 className="size-4 shrink-0 text-foreground-muted" aria-hidden />
          School {clock12(e.schoolHours.start)} to {clock12(e.schoolHours.end)}
        </p>
      )}
      <div className="mt-3 flex items-center justify-between gap-3">
        <p className={cn("text-sm font-semibold", e.paperCount === 0 ? "text-foreground-muted" : "text-foreground")}>
          {papersText(e.paperCount)}
          {e.paperCount > 0 && <span className="font-normal text-foreground-muted"> · {classesText(e.classCount)}</span>}
        </p>
        {editable && (
          <div className="flex shrink-0 items-center gap-2">
            {inactive ? (
              <Button variant="secondary" size="sm" aria-label={`Make ${e.name} active`} onClick={() => onSwitch(e)}>
                <ArchiveRestore className="size-4" aria-hidden />
                Make active
              </Button>
            ) : (
              <>
                {!e.closed && (
                  <Button variant="secondary" size="sm" aria-label={`Change ${e.name}`} onClick={() => onChange(e)}>
                    <Pencil className="size-4" aria-hidden />
                  </Button>
                )}
                {!e.held && !e.closed && (
                  <Button variant="secondary" size="sm" aria-label={`Make ${e.name} inactive`} onClick={() => onSwitch(e)}>
                    <Archive className="size-4" aria-hidden />
                    Make inactive
                  </Button>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </article>
  );
}

/**
 * Exam (`/school/exams`; 2026-11-26 its own row at the top of the menu, it was Test & Exam under Manage school) with its tabs, kept in the
 * address: **Exams**, the year's exams and tests (Half-Yearly, Annual, Unit, Monthly, Class test), the one that is on first,
 * found by whether they have come, each for the whole school, some departments or some classes, the pencil and Make inactive on each card (2026-12-09: no page inside a card); **Students**
 * and **Rooms**. Which class writes what on which day at which time is made in Timetable > Exam timetable (the Exam Time Table tab went there,
 * 2026-12-09). One read of the list serves the tabs and the filter, so choosing a status asks for nothing; the inactive exams (never deleted)
 * are read only when **Inactive** is chosen.
 */
export default function ExamsPage() {
  // A year that is over is only looked at: no Schedule exam (the server refuses it too).
  const readOnly = useReadOnlyYear();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const asked = params.get("tab");
  const tab: Tab = asked === "students" || asked === "rooms" ? asked : "exams";
  const res = useGetExamsQuery();
  const [show, setShow] = useState<Show>("all");
  const [scheduleOpen, setScheduleOpen] = useState(false);
  // The Exam timetable's Schedule exam lands here with the window already open (2026-12-31): `?schedule=1`, taken off when it is closed.
  const cameToSchedule = params.has("schedule");
  const scheduling = !readOnly && (scheduleOpen || cameToSchedule);
  const [changing, setChanging] = useState<Exam | null>(null);
  const [asking, setAsking] = useState<Exam | null>(null);
  const [setActive, { isLoading: switching }] = useSetExamActiveMutation();
  const result = useResultModal();
  const items = res.data?.data.items;
  const inactive = res.data?.data.inactive ?? 0;
  // With the last inactive one made active again, the filter that showed it is gone.
  const showing = show === "inactive" && inactive === 0 ? "all" : show;
  const old = useGetExamsQuery({ status: "inactive" }, { skip: showing !== "inactive" });
  const shown = showing === "inactive" ? old.data?.data.items : (items ?? []).filter((e) => showing === "all" || e.status === showing);
  const schedule = (
    <Button onClick={() => setScheduleOpen(true)}>
      <CalendarPlus className="size-4" aria-hidden />
      Schedule exam
    </Button>
  );
  async function switchTo(exam: Exam, active: boolean) {
    try {
      await setActive({ id: exam.id, active }).unwrap();
      setAsking(null);
      if (active) result.done("Made active", `${exam.name} is back, with its papers and marks.`);
      else result.done("Made inactive", `${exam.name} is inactive. Nothing was removed.`);
    } catch (err) {
      setAsking(null);
      result.failed(active ? "Could not make it active" : "Could not make it inactive", getApiError(err)?.message ?? "Please try again.");
    }
  }
  function closeSchedule() {
    setScheduleOpen(false);
    if (!cameToSchedule) return;
    setParams(
      (prev) => {
        const p = new URLSearchParams(prev);
        p.delete("schedule");
        return p;
      },
      { replace: true }
    );
  }
  const openTab = (next: Tab) =>
    setParams((prev) => {
      const p = new URLSearchParams(prev);
      // The exam (and its class) chosen in one tab stays for the others.
      if (next !== "exams") p.set("tab", next);
      else {
        p.delete("tab");
        p.delete("exam");
        p.delete("class");
        p.delete("section");
      }
      return p;
    });

  // The Exam Time Table tab went to Timetable > Exam timetable (2026-12-09): an old link or bookmark lands there, on the same exam and class.
  if (asked === "timetable") {
    const same = new URLSearchParams();
    for (const name of ["exam", "class"]) if (params.get(name)) same.set(name, params.get(name)!);
    return <Navigate to={`/school/exam-timetable${same.size > 0 ? `?${same}` : ""}`} replace />;
  }

  return (
    <div className="space-y-6">
      <StudentFormHeader title="Exam" crumbs={[{ label: "Dashboard", to: "/dashboard" }]} actions={items && items.length > 0 && !readOnly ? schedule : undefined} />
      {/* Like the Students tabs (2026-11-27, the user's screenshot): side by side over a line, the open one with the orange bar, the exams counted. */}
      <PageTabs
        label="Exam"
        tabs={[
          { id: "exams", label: "Exams", count: items?.length },
          // 2026-11-27: every child with their roll number, and the rooms they sit in.
          { id: "students", label: "Students" },
          { id: "rooms", label: "Rooms" },
        ]}
        value={tab}
        onChange={openTab}
      />

      <TabPanel tab={tab}>
        {res.isLoading ? (
          <Skeleton className="h-64 rounded-2xl" />
        ) : !items ? (
          <Card className="px-5 py-8 text-center text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the exams."}</Card>
        ) : tab !== "exams" ? (
          <ExamWorkspace items={items} tab={tab} />
        ) : (
          <ExamList items={items} inactive={inactive} shown={shown} failed={showing === "inactive" ? getApiError(old.error)?.message : undefined} show={showing} onShow={setShow} schedule={readOnly ? null : schedule} editable={!readOnly} onChange={setChanging} onSwitch={(exam) => (exam.active === false ? void switchTo(exam, true) : setAsking(exam))} />
        )}
      </TabPanel>

      {scheduling && <ExamDialog exam={null} onClose={closeSchedule} onSaved={(made) => navigate(`/school/exam-timetable?exam=${made.id}`, { replace: cameToSchedule })} />}
      {changing && (
        <ExamDialog
          exam={changing}
          onClose={() => setChanging(null)}
          onSaved={(saved) => {
            setChanging(null);
            result.done("Saved", `${saved.name} is changed.`);
          }}
        />
      )}
      {asking && (
        <AppModal
          title={`Make ${asking.name} inactive?`}
          icon={Archive}
          size="sm"
          busy={switching}
          onClose={() => setAsking(null)}
          footer={
            <>
              <HeroButton variant="secondary" onPress={() => setAsking(null)} isDisabled={switching}>
                Cancel
              </HeroButton>
              <HeroButton variant="primary" isPending={switching} onPress={() => void switchTo(asking, false)}>
                Make inactive
              </HeroButton>
            </>
          }
        >
          <p className="text-sm text-foreground">{`Its papers and all marks are kept. Teachers and parents do not see it until you make it active again.`}</p>
        </AppModal>
      )}
      {result.modal}
    </div>
  );
}

/**
 * The Exams tab: the cards, with the status filter; with none, the offer to schedule the first. `shown` is what the filter leaves (undefined while
 * the inactive ones are being read).
 */
function ExamList({ items, inactive, shown, failed, show, onShow, schedule, editable, onChange, onSwitch }: { items: Exam[]; inactive: number; shown: Exam[] | undefined; failed?: string; show: Show; onShow: (next: Show) => void; schedule: ReactNode; editable: boolean; onChange: (exam: Exam) => void; onSwitch: (exam: Exam) => void }) {
  const filters = inactive > 0 ? [...SHOWS, INACTIVE] : SHOWS;
  const none = items.length === 0;
  return (
    <div className="space-y-6">
      {(!none || inactive > 0) && (
        <div role="radiogroup" aria-label="Show" className="inline-flex rounded-lg bg-surface-muted p-1">
          {filters.map((s) => (
            <label
              key={s.value}
              className={cn(
                "inline-flex h-8 cursor-pointer items-center rounded-md px-4 text-sm font-semibold transition-colors has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-primary/20",
                show === s.value ? "bg-surface text-primary-deep shadow-sm" : "text-foreground-muted hover:text-foreground"
              )}
            >
              <input type="radio" name="exam-show" className="sr-only" checked={show === s.value} onChange={() => onShow(s.value)} />
              {s.label}
            </label>
          ))}
        </div>
      )}
      {none && show !== "inactive" ? (
        <Card className="flex flex-col items-center gap-3 px-5 py-14 text-center">
          <span className="flex size-12 items-center justify-center rounded-2xl bg-primary-soft text-primary">
            <ClipboardList className="size-6" aria-hidden />
          </span>
          <p className="text-base font-bold text-foreground">No exams or tests yet</p>
          {schedule}
        </Card>
      ) : failed ? (
        <p className="py-10 text-center text-sm text-danger">{failed}</p>
      ) : !shown ? (
        <Skeleton className="h-40 rounded-2xl" />
      ) : shown.length === 0 ? (
        <p className="py-10 text-center text-sm text-foreground-muted">Nothing here</p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {shown.map((e) => (
            <ExamCard key={e.id} exam={e} editable={editable} onChange={onChange} onSwitch={onSwitch} />
          ))}
        </div>
      )}
    </div>
  );
}
