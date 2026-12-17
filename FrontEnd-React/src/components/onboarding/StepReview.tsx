import { ArrowLeft, CalendarDays, GraduationCap, MapPin, Pencil, School, Send, UserRound, type LucideIcon } from "lucide-react";
import { API_URL } from "../../redux/api/baseQueryWithReauth";
import { Button } from "../ui/Button";
import { boardLabel, designationLabel, formatAffiliations, formatBoards, formatPhone } from "../../constants/schoolOptions";
import { ONBOARDING_STAGES, stageOfServerStep } from "../../constants/onboardingStages";
import { formatDayRange } from "../../utils/academicYear";
import { plural } from "../../utils/academics";
import { defaultBranchName } from "../../utils/branches";
import { planFacts, type PlanFacts } from "../../utils/mediumPlans";
import { cn } from "../../utils/helpers";
import { readPoint } from "../../utils/placeAddress";
import { PinLink } from "../location/PinLink";
import type { BoardEntry, SchoolSteps } from "../../types";

type Answer = string | number | null | undefined;
const isEmpty = (value: Answer) => value === undefined || value === null || value === "";

/** What was answered, or "Not provided" in grey. */
function Value({ value }: { value: Answer }) {
  const empty = isEmpty(value);
  return <dd className={cn("text-sm [overflow-wrap:anywhere]", empty ? "text-foreground-muted/60" : "font-semibold text-foreground")}>{empty ? "Not provided" : value}</dd>;
}

const LABEL = "text-[11px] font-semibold uppercase tracking-wider text-foreground-muted";

/** The answers of a part that has the whole width: each with its name above it, in columns that line up. */
function Facts({ children }: { children: React.ReactNode }) {
  return <dl className="grid gap-x-6 gap-y-5 sm:grid-cols-2 lg:grid-cols-4">{children}</dl>;
}

function Fact({ label, value, wide }: { label: string; value: Answer; wide?: boolean }) {
  return (
    <div className={cn("min-w-0 space-y-1", wide && "sm:col-span-2")}>
      <dt className={LABEL}>{label}</dt>
      <Value value={value} />
    </div>
  );
}

/** The answers of a narrow box: one under the other, every name in the same column and every answer in the next. */
function Lines({ children }: { children: React.ReactNode }) {
  return <dl className="divide-y divide-border/70">{children}</dl>;
}

function Line({ label, value, children }: { label: string; value?: Answer; children?: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[7.5rem_minmax(0,1fr)] items-baseline gap-x-3 py-2">
      <dt className={LABEL}>{label}</dt>
      {children ? <dd className="min-w-0">{children}</dd> : <Value value={value} />}
    </div>
  );
}

/** Opens the screen where a part was filled in; what was typed there is still there. */
function EditButton({ part, onClick }: { part: string; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={`Edit ${part}`}
      onClick={onClick}
      className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-white px-3 py-1.5 text-xs font-semibold text-foreground-muted transition-colors hover:border-primary/40 hover:bg-primary-soft hover:text-primary"
    >
      <Pencil className="size-3" aria-hidden />
      Edit
    </button>
  );
}

/** One step of the form read back, as its own card: the same name as in the list at the side. */
function StepCard({ icon: Icon, title, action, children }: { icon: LucideIcon; title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="overflow-hidden rounded-2xl border border-white bg-white/90 shadow-raised">
      <header className="flex items-center gap-3 border-b border-border px-4 py-3.5 sm:px-6">
        <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
          <Icon className="size-5" />
        </span>
        <h3 className="min-w-0 flex-1 text-base font-bold text-foreground">{title}</h3>
        {action}
      </header>
      <div className="p-4 sm:p-6">{children}</div>
    </section>
  );
}

/** A box inside a card (a branch's address, one medium's classes): its name on a tinted strip with its Edit, then its lines. */
function Box({ title, edit, children }: { title: string; edit: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-border">
      <div className="flex items-center justify-between gap-3 border-b border-border bg-surface-muted/60 px-4 py-2.5">
        <h4 className="min-w-0 text-sm font-bold text-foreground [overflow-wrap:anywhere]">{title}</h4>
        {edit}
      </div>
      <div className="flex-1 px-4 py-1">{children}</div>
    </div>
  );
}

/** One of the figures at the top. */
function Figure({ value, label }: { value: number; label: string }) {
  return (
    <div className="rounded-xl border border-primary/15 bg-white px-4 py-2.5 text-center">
      <p className="text-xl font-bold leading-tight tabular-nums text-primary">{value}</p>
      <p className="text-[11px] font-semibold uppercase tracking-wider text-foreground-muted">{label}</p>
    </div>
  );
}

/** One medium's classes: how many, their seats, the streams of 11 and 12, and when school is. */
function MediumBox({ title, part, facts, onEdit }: { title: string; part: string; facts: PlanFacts; onEdit: () => void }) {
  return (
    <Box title={title} edit={<EditButton part={part} onClick={onEdit} />}>
      <Lines>
        <Line label="Classes" value={facts.range ? `${facts.range} · ${plural(facts.classes, "class")}` : null} />
        <Line label="Sections and seats" value={`${facts.sections > 0 ? plural(facts.sections, "section") : "No sections"} · ${plural(facts.seats, "seat")} in all`} />
        {facts.rooms > 0 && <Line label="Rooms" value={`${facts.rooms} of ${plural(facts.classes, "class")} ${facts.rooms === 1 ? "has" : "have"} a room`} />}
        {facts.streams.length > 0 && (
          <Line label="Streams">
            <ul aria-label="Streams" className="flex flex-wrap gap-1.5">
              {facts.streams.map((stream) => (
                <li key={stream} className="rounded-full bg-primary-soft px-2.5 py-0.5 text-xs font-semibold text-primary">
                  {stream}
                </li>
              ))}
            </ul>
          </Line>
        )}
        <Line label="School days" value={facts.days} />
        <Line label="Timing" value={[facts.timing, facts.saturday && `Saturday ${facts.saturday}`].filter(Boolean).join(" · ")} />
      </Lines>
    </Box>
  );
}

/**
 * The last screen before the form is sent: everything the school wrote. A summary at the top (the school and its figures), then one card
 * for each step in the order they were filled in: School Details (the school, and each branch's address and contact), Academic Year (the
 * year and the boards), Class Sections (a box for each medium, under its branch) and Your Profile. Every Edit button opens the screen
 * where that part was filled in (`onEdit` is given the screen's number, 1 to 4), and what was typed there is still there. Below: the
 * confirmation, and Previous and Submit.
 */
export function StepReview({
  steps,
  confirmed,
  onConfirmedChange,
  onEdit,
  onBack,
  onSubmit,
  submitting,
  resubmit,
  error,
  missingSteps,
}: {
  steps: SchoolSteps;
  confirmed: boolean;
  onConfirmedChange: (value: boolean) => void;
  /** Opens a screen of the form (1 School Details, 2 Academic Year, 3 Class Sections, 4 Your Profile). */
  onEdit: (stage: number) => void;
  onBack: () => void;
  onSubmit: () => void;
  submitting: boolean;
  resubmit: boolean;
  error: string | null;
  /** The saved steps (1 to 3) the server says are not finished. */
  missingSteps: number[];
}) {
  const s1 = steps[1];
  const s2 = steps[2];
  const s3 = steps[3];
  // A school with more than one branch: each has its own address and boards. The first branch is the school's own answers.
  const others = s2.branches ?? [];
  const many = others.length > 0;
  const branchNames = [s2.branchName || defaultBranchName(0), ...others.map((b, i) => b.branchName || defaultBranchName(i + 1))];
  const places = [{ ...s2, udiseCode: s1.udiseCode }, ...others];
  const boardsOf = [s1.boards, ...others.map((b) => s1.branchBoards?.find((x) => x.key === b.key)?.boards ?? [])];
  // Every medium of every board, named by its board too when the school has several branches or the branch follows more than one board.
  const mediumsOf = (boards: BoardEntry[]) =>
    boards.flatMap((entry) =>
      (entry.plans ?? []).map((plan) => ({
        title: `${(many || boards.length > 1) && entry.board ? `${boardLabel(entry)} · ` : ""}${plan.medium} Medium`,
        facts: planFacts(plan),
      }))
    );
  const branchMediums = boardsOf.map(mediumsOf);
  const mediums = branchMediums.flat();
  const total = (pick: (facts: PlanFacts) => number) => mediums.reduce((n, m) => n + pick(m.facts), 0);
  // Branches with one medium each stand next to each other, so no half of the card is left empty.
  const sideBySide = many && branchMediums.every((list) => list.length === 1);

  return (
    <div className="space-y-5">
      {/* The whole school at a glance. */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-4 rounded-2xl border border-primary/20 bg-primary-soft/60 p-4 sm:p-5">
        <span className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-white bg-white shadow-card">
          {s1.logoUrl ? <img src={`${API_URL}${s1.logoUrl}`} alt="School logo" className="size-full object-contain" /> : <School className="size-7 text-primary" aria-hidden />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-xl font-bold leading-tight text-foreground [overflow-wrap:anywhere]">{s1.schoolName}</p>
          <p className="mt-1 text-sm text-foreground-muted">
            {[s1.schoolType, s1.academicYear?.name && `Session ${s1.academicYear.name}`, [s2.city, s2.state].filter(Boolean).join(", ")].filter(Boolean).join(" · ")}
          </p>
        </div>
        <div className="grid w-full grid-cols-2 gap-2.5 sm:flex sm:w-auto">
          {many && <Figure value={branchNames.length} label="Branches" />}
          <Figure value={mediums.length} label={mediums.length === 1 ? "Medium" : "Mediums"} />
          <Figure value={total((f) => f.classes)} label="Classes" />
          <Figure value={total((f) => f.seats)} label="Seats" />
        </div>
      </div>

      <StepCard icon={School} title="School Details" action={<EditButton part="School" onClick={() => onEdit(1)} />}>
        <div className="space-y-6">
          <Facts>
            <Fact label="Name" value={s1.schoolName} />
            <Fact label="Type" value={s1.schoolType} />
            <Fact label="Students" value={s1.approxStudents} />
            <Fact label="Established" value={s1.establishedYear} />
            {many ? <Fact label="Branches" value={branchNames.join(", ")} wide /> : <Fact label="UDISE+ code" value={s1.udiseCode} />}
          </Facts>
          {many ? (
            // One box for each branch, side by side, so they can be compared; together they fill the width.
            <div className={cn("grid gap-4 md:grid-cols-2", places.length > 2 && "xl:grid-cols-3")}>
              {places.map((place, i) => (
                <Box key={i} title={`Address and contact · ${branchNames[i]}`} edit={<EditButton part={`Address and contact · ${branchNames[i]}`} onClick={() => onEdit(1)} />}>
                  <Lines>
                    <Line label="Address" value={[place.addressLine1, place.addressLine2].filter(Boolean).join(", ")} />
                    <Line label="City" value={place.city} />
                    <Line label="District" value={place.district} />
                    <Line label="Division" value={place.division} />
                    <Line label="State" value={place.state} />
                    <Line label="PIN code" value={place.pincode} />
                    {readPoint(place.latitude, place.longitude) && (
                      <Line label="Map pin">
                        <PinLink latitude={place.latitude} longitude={place.longitude} />
                      </Line>
                    )}
                    <Line label="Phone" value={formatPhone(place.schoolPhone)} />
                    <Line label="Email" value={place.schoolEmail} />
                    <Line label="Website" value={place.website} />
                    <Line label="UDISE+ code" value={place.udiseCode} />
                  </Lines>
                </Box>
              ))}
            </div>
          ) : (
            <div className="border-t border-border pt-5">
              <div className="mb-4 flex items-center justify-between gap-3">
                <h4 className="flex items-center gap-2 text-sm font-bold text-foreground">
                  <MapPin className="size-4 text-primary" aria-hidden />
                  Address and contact
                </h4>
                <EditButton part="Address and contact" onClick={() => onEdit(1)} />
              </div>
              <Facts>
                <Fact label="Address" value={[s2.addressLine1, s2.addressLine2].filter(Boolean).join(", ")} wide />
                <Fact label="City" value={s2.city} />
                <Fact label="PIN code" value={s2.pincode} />
                <Fact label="District" value={s2.district} />
                <Fact label="Division" value={s2.division} />
                <Fact label="State" value={s2.state} />
                {readPoint(s2.latitude, s2.longitude) && (
                  <div className="min-w-0 space-y-1">
                    <dt className={LABEL}>Map pin</dt>
                    <dd>
                      <PinLink latitude={s2.latitude} longitude={s2.longitude} />
                    </dd>
                  </div>
                )}
                <Fact label="Phone" value={formatPhone(s2.schoolPhone)} />
                <Fact label="Email" value={s2.schoolEmail} wide />
                <Fact label="Website" value={s2.website} wide />
              </Facts>
            </div>
          )}
        </div>
      </StepCard>

      <StepCard icon={CalendarDays} title="Academic Year" action={<EditButton part="Academic year" onClick={() => onEdit(2)} />}>
        <Facts>
          <Fact label="Academic year" value={s1.academicYear?.name} />
          <Fact label="Session" value={formatDayRange(s1.academicYear?.startDate ?? "", s1.academicYear?.endDate ?? "")} />
          {many ? (
            boardsOf.map((boards, i) => <Fact key={i} label={branchNames[i]} value={[formatBoards(boards), formatAffiliations(boards)].filter(Boolean).join(" · ")} />)
          ) : (
            <>
              <Fact label="Board and medium" value={formatBoards(s1.boards)} />
              <Fact label="Affiliation no." value={formatAffiliations(s1.boards)} />
            </>
          )}
        </Facts>
      </StepCard>

      <StepCard icon={GraduationCap} title="Class Sections" action={mediums.length === 0 ? <EditButton part="Classes and timing" onClick={() => onEdit(3)} /> : undefined}>
        {mediums.length === 0 ? (
          <Facts>
            <Fact label="Classes" value={null} />
          </Facts>
        ) : (
          <div className={cn(sideBySide ? cn("grid items-start gap-4 lg:grid-cols-2", branchMediums.length > 2 && "xl:grid-cols-3") : "space-y-6")}>
            {branchMediums.map((list, b) => (
              <div key={b} className="min-w-0">
                {many && (
                  <p className="mb-3 flex items-center gap-2 text-sm font-bold text-foreground">
                    <span className="rounded-lg bg-primary px-2.5 py-1 text-xs font-bold text-primary-foreground">{branchNames[b]}</span>
                    <span className="h-px flex-1 bg-border" aria-hidden />
                  </p>
                )}
                <div className={cn("grid items-start gap-4", list.length > 1 && "lg:grid-cols-2", list.length > 2 && "2xl:grid-cols-3")}>
                  {list.map(({ title, facts }) => (
                    <MediumBox key={title} title={title} part={many ? `${branchNames[b]} · ${title}` : title} facts={facts} onEdit={() => onEdit(3)} />
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </StepCard>

      <StepCard icon={UserRound} title="Your Profile" action={<EditButton part="Registered by" onClick={() => onEdit(4)} />}>
        <Facts>
          <Fact label="Registered by" value={s3.adminName} />
          <Fact label="Role" value={designationLabel(s3.designation, s3.designationOther)} />
          <Fact label="Mobile" value={formatPhone(s3.mobile)} />
          <Fact label="Alternate mobile" value={formatPhone(s3.alternateMobile)} />
        </Facts>
      </StepCard>

      {missingSteps.length > 0 && (
        <p role="alert" className="rounded-lg bg-warning-soft px-3 py-2 text-sm text-warning">
          Some steps are not finished:{" "}
          {missingSteps.map((step, i) => {
            const stage = stageOfServerStep(step);
            return (
              <span key={step}>
                {i > 0 && ", "}
                <button type="button" className="font-medium underline" onClick={() => onEdit(stage)}>
                  {ONBOARDING_STAGES[stage - 1].label}
                </button>
              </span>
            );
          })}
          .
        </p>
      )}

      <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-white bg-white/90 px-4 py-4 text-sm font-medium text-foreground shadow-card transition-colors has-[:checked]:border-primary/40 has-[:checked]:bg-primary-soft/60 sm:px-6">
        <input
          type="checkbox"
          checked={confirmed}
          onChange={(e) => onConfirmedChange(e.target.checked)}
          className="mt-0.5 size-[18px] shrink-0 rounded border-border accent-[var(--primary)]"
        />
        <span>I confirm that the information above is correct, and that I am authorised to register this school.</span>
      </label>

      {error && (
        <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">
          {error}
        </p>
      )}

      <div className="flex items-center justify-between gap-3">
        <Button type="button" variant="outline" onClick={onBack} disabled={submitting} className="rounded-xl border-primary! px-5 text-primary hover:bg-primary-soft">
          <ArrowLeft className="size-4" aria-hidden />
          Previous
        </Button>
        <Button type="button" onClick={onSubmit} loading={submitting} disabled={!confirmed} className="rounded-xl px-6">
          <Send className="size-4" aria-hidden />
          {resubmit ? "Resubmit for approval" : "Submit for approval"}
        </Button>
      </div>
    </div>
  );
}
