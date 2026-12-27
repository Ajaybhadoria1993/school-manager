import { useEffect, useId, useMemo, useState } from "react";
import { CalendarDays, ChevronDown, GraduationCap, Minus, Plus, Scissors, Trash2, UserRoundCog, UsersRound } from "lucide-react";
import { StudentFormHeader } from "../../components/students/StudentFormHeader";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Select } from "../../components/ui/Select";
import { Skeleton } from "../../components/ui/Skeleton";
import { Switch } from "../../components/ui/Switch";
import { useToast } from "../../components/ui/toast-context";
import { STAFF_ROLES } from "../../constants/staffMembers";
import { useGetPaidLeaveRuleQuery, useSetPaidLeaveRuleMutation } from "../../redux/api/attendanceApi";
import { useGetStaffMembersQuery } from "../../redux/api/staffApi";
import { useGetTeachersQuery } from "../../redux/api/timetableApi";
import type { HalfDayCut, PaidLeaveRule } from "../../types/attendance";
import { getApiError } from "../../utils/apiErrors";
import { cn } from "../../utils/helpers";
import { LeaveGuard } from "../../components/ui/LeaveGuard";

/** The days of a box as text, so an empty box ("no limit a month") can be told from a 0. */
interface Draft {
  teacherDays: string;
  teacherPerMonth: string;
  staffDays: string;
  staffPerMonth: string;
  roles: { role: string; days: string; perMonth: string }[];
  extras: { person: string; days: string }[];
  halfDayCut: HalfDayCut;
  halfDayUsesLeave: boolean;
}

const text = (n: number | null) => (n === null ? "" : String(n));
const draftOf = (rule: PaidLeaveRule): Draft => ({
  teacherDays: text(rule.teacherDays),
  teacherPerMonth: text(rule.teacherPerMonth),
  staffDays: text(rule.staffDays),
  staffPerMonth: text(rule.staffPerMonth),
  roles: rule.roles.map((r) => ({ role: r.role, days: text(r.days), perMonth: text(r.perMonth) })),
  extras: rule.extras.map((e) => ({ person: `${e.personType}:${e.personId}`, days: text(e.days) })),
  halfDayCut: rule.halfDayCut,
  halfDayUsesLeave: rule.halfDayUsesLeave,
});

/** Whole days only; the most a box takes is `max`. "" is not a number. */
const wholeDays = (value: string, max: number) => (/^\d{1,3}$/.test(value.trim()) && Number(value) <= max ? Number(value) : null);
const MAX_YEAR = 100;
const MAX_MONTH = 31;

const HALF_DAY_CUTS: { value: string; label: string; cut: HalfDayCut }[] = [
  { value: "0", label: "No pay cut", cut: 0 },
  { value: "0.5", label: "Half a day's pay", cut: 0.5 },
  { value: "1", label: "A whole day's pay", cut: 1 },
];

/** A number of days with a minus and a plus beside it. A box that may be empty says what empty means ("No limit"). */
function Days({ label, value, onChange, max, empty }: { label: string; value: string; onChange: (next: string) => void; max: number; empty?: string }) {
  const id = useId();
  const n = value === "" ? null : Number(value);
  const step = (by: number) => onChange(String(Math.min(max, Math.max(0, (Number.isFinite(n) ? (n as number) : 0) + by))));
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1.5 flex items-center gap-1.5 text-body-label">
        <CalendarDays className="size-3.5 text-foreground-muted" aria-hidden />
        {label}
      </label>
      <div className="flex h-11 w-full items-stretch overflow-hidden rounded-xl border border-border bg-surface shadow-sm focus-within:ring-4 focus-within:ring-primary/20">
        <button type="button" aria-label={`Fewer ${label.toLowerCase()}`} disabled={n === null || n <= 0} onClick={() => step(-1)} className="grid w-11 shrink-0 cursor-pointer place-items-center text-foreground-muted hover:bg-surface-muted hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40">
          <Minus className="size-4" aria-hidden />
        </button>
        <input id={id} inputMode="numeric" value={value} placeholder={empty} maxLength={3} onChange={(e) => onChange(e.target.value.replace(/[^\d]/g, ""))} className="min-w-0 flex-1 border-x border-border bg-transparent text-center text-base font-semibold text-foreground outline-none placeholder:text-sm placeholder:font-medium placeholder:text-foreground-muted" />
        <button type="button" aria-label={`More ${label.toLowerCase()}`} disabled={n !== null && n >= max} onClick={() => step(1)} className="grid w-11 shrink-0 cursor-pointer place-items-center text-foreground-muted hover:bg-surface-muted hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40">
          <Plus className="size-4" aria-hidden />
        </button>
      </div>
    </div>
  );
}

/** What a level gives, in a line: "8 a year, at most 1 a month". */
const gives = (year: string, month: string) => (year === "" ? "–" : `${year} a year${month === "" ? "" : `, at most ${month} a month`}`);

/** One card of the rule: a tinted head with its icon, name and a line of what it gives (the head opens and closes it), and the boxes under it. */
function Section({ icon: Icon, title, summary, children }: { icon: typeof GraduationCap; title: string; summary?: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(true);
  return (
    <Card className="overflow-hidden p-0">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex w-full cursor-pointer items-center gap-3 bg-primary-soft/50 px-5 py-4 text-left hover:bg-primary-soft/70">
        <span className="grid size-10 place-items-center rounded-xl bg-surface text-primary shadow-sm" aria-hidden>
          <Icon className="size-5" />
        </span>
        <h2 className="text-section-heading">{title}</h2>
        {summary && <span className="ml-auto rounded-full bg-surface px-3 py-1 text-xs font-semibold text-primary-deep shadow-sm">{summary}</span>}
        <ChevronDown className={cn("size-5 shrink-0 text-foreground-muted transition-transform", !summary && "ml-auto", open && "rotate-180")} aria-hidden />
      </button>
      {open && <div className="space-y-5 p-5">{children}</div>}
    </Card>
  );
}

/**
 * Attendance > Paid leave (2026-12-23, the owner): the school's own rule for the leave it pays. For its teachers and for its staff (a role may have
 * its own) the days of leave a year that are paid and, when the school wants, the most that one month pays; extra days for one person; and what a
 * half day costs. Each teacher's and staff member's attendance then says how much of their leave was paid and how much is left. Changed with Save.
 */
export default function PaidLeavePage() {
  const res = useGetPaidLeaveRuleQuery();
  const teachers = useGetTeachersQuery({ status: "active" });
  const staff = useGetStaffMembersQuery({ status: "active" });
  const [save, { isLoading: saving }] = useSetPaidLeaveRuleMutation();
  const toast = useToast();
  const rule = res.data?.data;
  const [draft, setDraft] = useState<Draft | null>(null);
  useEffect(() => {
    if (rule) setDraft(draftOf(rule));
  }, [rule]);

  const people = useMemo(() => {
    const listed = [
      ...(teachers.data?.data.items ?? []).map((t) => ({ value: `teacher:${t.id}`, label: `${t.name} (Teacher)` })),
      ...(staff.data?.data.items ?? []).map((s) => ({ value: `staff:${s.id}`, label: `${s.name} (Staff)` })),
    ];
    // A person kept in the rule who has since left is still named, so the row is not blank.
    const known = new Set(listed.map((p) => p.value));
    return [...listed, ...(rule?.extras ?? []).filter((e) => !known.has(`${e.personType}:${e.personId}`)).map((e) => ({ value: `${e.personType}:${e.personId}`, label: e.name }))];
  }, [teachers.data, staff.data, rule]);

  if (!draft || !rule) {
    return (
      <div className="space-y-6">
        <StudentFormHeader title="Paid leave" crumbs={[{ label: "Dashboard", to: "/dashboard" }]} />
        {res.isFetching || !res.error ? <Skeleton className="h-96 rounded-2xl" /> : <p className="text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the paid leave."}</p>}
      </div>
    );
  }

  const changed = JSON.stringify(draft) !== JSON.stringify(draftOf(rule));
  const set = (next: Partial<Draft>) => setDraft({ ...draft, ...next });
  const usedRoles = draft.roles.map((r) => r.role);
  const usedPeople = draft.extras.map((e) => e.person);
  const monthOf = (value: string) => (value === "" ? null : wholeDays(value, MAX_MONTH));

  async function submit() {
    if (!draft) return;
    const teacherDays = wholeDays(draft.teacherDays, MAX_YEAR);
    const staffDays = wholeDays(draft.staffDays, MAX_YEAR);
    const roles = draft.roles.map((r) => ({ role: r.role, days: wholeDays(r.days, MAX_YEAR), perMonth: monthOf(r.perMonth), blankMonth: r.perMonth !== "" && monthOf(r.perMonth) === null }));
    const extras = draft.extras.map((e) => ({ person: e.person, days: wholeDays(e.days, MAX_YEAR) }));
    const badMonth = (draft.teacherPerMonth !== "" && monthOf(draft.teacherPerMonth) === null) || (draft.staffPerMonth !== "" && monthOf(draft.staffPerMonth) === null) || roles.some((r) => r.blankMonth);
    if (teacherDays === null || staffDays === null || badMonth || roles.some((r) => !r.role || r.days === null) || extras.some((e) => !e.person || e.days === null)) {
      toast.push("error", `Write the days as whole numbers (a year up to ${MAX_YEAR}, a month up to ${MAX_MONTH}), and choose a role or a person for each row.`, "Could not save");
      return;
    }
    try {
      await save({
        teacherDays,
        teacherPerMonth: monthOf(draft.teacherPerMonth),
        staffDays,
        staffPerMonth: monthOf(draft.staffPerMonth),
        roles: roles.map((r) => ({ role: r.role, days: r.days as number, perMonth: r.perMonth })),
        extras: extras.map((e) => {
          const [personType, personId] = e.person.split(":");
          return { personType: personType as "teacher" | "staff", personId, days: e.days as number };
        }),
        halfDayCut: draft.halfDayCut,
        halfDayUsesLeave: draft.halfDayUsesLeave,
      }).unwrap();
      toast.push("success", "Paid leave is saved.", "Saved");
    } catch (error) {
      toast.push("error", getApiError(error)?.message ?? "Try again.", "Could not save");
    }
  }

  return (
    <div className="space-y-6 pb-4">
      <LeaveGuard when={changed} />
      <StudentFormHeader title="Paid leave" crumbs={[{ label: "Dashboard", to: "/dashboard" }]} />
      <div className="space-y-4">
        <Section icon={GraduationCap} title="Teachers" summary={gives(draft.teacherDays, draft.teacherPerMonth)}>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <Days label="Paid leave a year" value={draft.teacherDays} onChange={(v) => set({ teacherDays: v })} max={MAX_YEAR} />
            <Days label="Most in one month" value={draft.teacherPerMonth} onChange={(v) => set({ teacherPerMonth: v })} max={MAX_MONTH} empty="No limit" />
          </div>
        </Section>

        <Section icon={UsersRound} title="Staff" summary={gives(draft.staffDays, draft.staffPerMonth)}>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <Days label="Paid leave a year" value={draft.staffDays} onChange={(v) => set({ staffDays: v })} max={MAX_YEAR} />
            <Days label="Most in one month" value={draft.staffPerMonth} onChange={(v) => set({ staffPerMonth: v })} max={MAX_MONTH} empty="No limit" />
          </div>
          <div className="space-y-3 border-t border-border pt-4">
            <h3 className="flex items-center gap-2 text-body-label">
              <UsersRound className="size-4 text-foreground-muted" aria-hidden />
              Different for some roles
            </h3>
            {draft.roles.map((r, i) => (
              <div key={i} className="grid items-end gap-4 sm:grid-cols-2 xl:grid-cols-[repeat(3,minmax(0,1fr))_auto]">
                <div className="min-w-0">
                  <span id={`role-${i}-label`} className="mb-1.5 block text-body-label">
                    Role
                  </span>
                  <Select
                    id={`role-${i}`}
                    options={STAFF_ROLES.map((role) => ({ value: role.key, label: role.label }))}
                    disabledValues={usedRoles.filter((x) => x !== r.role)}
                    placeholder="Choose a role"
                    value={r.role}
                    onChange={(role) => set({ roles: draft.roles.map((x, j) => (j === i ? { ...x, role } : x)) })}
                  />
                </div>
                <Days label="A year" value={r.days} onChange={(v) => set({ roles: draft.roles.map((x, j) => (j === i ? { ...x, days: v } : x)) })} max={MAX_YEAR} />
                <Days label="Most in a month" value={r.perMonth} onChange={(v) => set({ roles: draft.roles.map((x, j) => (j === i ? { ...x, perMonth: v } : x)) })} max={MAX_MONTH} empty="No limit" />
                <Button variant="outline" className="border-danger/30 bg-danger-soft text-danger hover:bg-danger-soft/70" aria-label="Remove this role" onClick={() => set({ roles: draft.roles.filter((_, j) => j !== i) })}>
                  <Trash2 className="size-4" aria-hidden />
                </Button>
              </div>
            ))}
            <Button variant="outline" onClick={() => set({ roles: [...draft.roles, { role: "", days: draft.staffDays, perMonth: draft.staffPerMonth }] })}>
              <Plus className="size-4" aria-hidden />
              Add a role
            </Button>
          </div>
        </Section>

        <Section icon={UserRoundCog} title="Extra for one person" summary={draft.extras.length > 0 ? `${draft.extras.length} ${draft.extras.length === 1 ? "person" : "people"}` : undefined}>
          {draft.extras.map((e, i) => (
            <div key={i} className="grid items-end gap-4 sm:grid-cols-2 xl:grid-cols-[repeat(2,minmax(0,1fr))_auto]">
              <div className="min-w-0">
                <span id={`person-${i}-label`} className="mb-1.5 block text-body-label">
                  Person
                </span>
                <Select
                  id={`person-${i}`}
                  options={people}
                  disabledValues={usedPeople.filter((x) => x !== e.person)}
                  placeholder="Choose a person"
                  value={e.person}
                  onChange={(person) => set({ extras: draft.extras.map((x, j) => (j === i ? { ...x, person } : x)) })}
                />
              </div>
              <Days label="Extra days a year" value={e.days} onChange={(v) => set({ extras: draft.extras.map((x, j) => (j === i ? { ...x, days: v } : x)) })} max={MAX_YEAR} />
              <Button variant="outline" className="border-danger/30 bg-danger-soft text-danger hover:bg-danger-soft/70" aria-label="Remove this person" onClick={() => set({ extras: draft.extras.filter((_, j) => j !== i) })}>
                <Trash2 className="size-4" aria-hidden />
              </Button>
            </div>
          ))}
          <Button variant="outline" onClick={() => set({ extras: [...draft.extras, { person: "", days: "" }] })}>
            <Plus className="size-4" aria-hidden />
            Add a person
          </Button>
        </Section>

        <Section icon={Scissors} title="Half day" summary={HALF_DAY_CUTS.find((c) => c.cut === draft.halfDayCut)?.label}>
          <div className="space-y-4">
            <div role="radiogroup" aria-label="Pay cut for a half day" className="grid gap-2 sm:grid-cols-3">
              {HALF_DAY_CUTS.map((c) => {
                const on = draft.halfDayCut === c.cut;
                return (
                  <button
                    key={c.value}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => set({ halfDayCut: c.cut })}
                    className={cn(
                      "flex cursor-pointer items-center gap-3 rounded-xl border-2 px-4 py-3 text-left text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20",
                      on ? "border-primary bg-primary-soft text-primary-deep" : "border-border bg-surface text-foreground hover:border-primary/50 hover:bg-surface-muted"
                    )}
                  >
                    {/* A round dot: empty to pick, filled when it is the one chosen. */}
                    <span aria-hidden="true" className={cn("flex size-5 shrink-0 items-center justify-center rounded-full border-2", on ? "border-primary bg-primary" : "border-foreground-muted bg-surface")}>
                      {on && <span className="size-2 rounded-full bg-white" />}
                    </span>
                    {c.label}
                  </button>
                );
              })}
            </div>
            <Switch checked={draft.halfDayUsesLeave} onChange={(on) => set({ halfDayUsesLeave: on })}>
              A half day takes half a day of paid leave first
            </Switch>
          </div>
        </Section>
      </div>

      {/* The buttons stay in view at the foot of the page, inside its column, so they follow a collapsed or open menu. */}
      <div className="sticky bottom-4 z-20 flex justify-end gap-2 rounded-2xl border border-border bg-surface/95 p-3 shadow-card backdrop-blur">
        <Button variant="outline" disabled={!changed || saving} onClick={() => setDraft(draftOf(rule))}>
          Cancel
        </Button>
        <Button loading={saving} disabled={!changed} onClick={submit}>
          Save
        </Button>
      </div>
    </div>
  );
}
