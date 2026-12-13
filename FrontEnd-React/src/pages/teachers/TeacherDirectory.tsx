import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { useCan } from "../../hooks/useCan";
import { BookX, FileUp, FilterX, Mail, Pencil, Phone, Plus, Search, SearchX, UserRoundCheck, UserRoundMinus, UsersRound } from "lucide-react";
import { STUDENT_PAGE_SIZES } from "../../constants/students";
import { DESIGNATIONS } from "../../constants/teachers";
import { useReadOnlyYear } from "../../hooks/useReadOnlyYear";
import { useGetStructureQuery } from "../../redux/api/academicsApi";
import { useGetSubjectsQuery, useGetTeacherSummaryQuery, useGetTeachersQuery } from "../../redux/api/timetableApi";
import { getApiError } from "../../utils/apiErrors";
import { cn } from "../../utils/helpers";
import { formatMobile } from "../../utils/students";
import type { Teacher, TeacherQuery } from "../../types";
import { StatTile } from "../../components/dashboard/school/StatTile";
import { CHIP, ChipLine } from "../../components/teachers/ChipLine";
import { ExportTeachersButton } from "../../components/teachers/ExportTeachersButton";
import { LoginStatusBadge } from "../../components/logins/LoginStatusBadge";
import { StudentAvatar } from "../../components/students/StudentAvatar";
import { StudentFormHeader } from "../../components/students/StudentFormHeader";
import { StudentPager } from "../../components/students/StudentPager";
import { StudentsNotice } from "../../components/students/StudentsNotice";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Input } from "../../components/ui/Input";
import { FilterBar, FilterSearch, FilterSelect } from "../../components/ui/FilterBar";
import { PageTabs, type PageTab } from "../../components/ui/PageTabs";
import { Skeleton } from "../../components/ui/Skeleton";
import { TabPanel } from "../../components/ui/TabPanel";
import { cameFrom } from "../../components/layout/nav-config";

/** The words of the address for each filter, in the order of the dropdowns (the user kept these three on 2026-11-03). */
const FILTER_KEYS = ["subject", "class", "designation"] as const;

const TH = "whitespace-nowrap px-4 py-3 text-left text-[13.5px] font-semibold text-foreground";
const outlineLink =
  "inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-border bg-surface px-4 text-sm font-semibold text-foreground shadow-sm transition-all duration-150 hover:border-[#cbd5e1] hover:bg-background focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20";
const iconLink =
  "inline-flex size-9 items-center justify-center rounded-lg border border-border bg-surface text-foreground-muted shadow-sm transition-all duration-150 hover:border-primary/30 hover:bg-primary-soft hover:text-primary-deep focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20";
const primaryLink =
  "inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-[0_4px_10px_-2px_rgb(37_99_235/0.4)] transition-all duration-150 hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20";

const oneOf = <T extends string>(value: string | null, allowed: readonly T[]): T | undefined => (value && (allowed as readonly string[]).includes(value) ? (value as T) : undefined);

/** Teaching (green) or Left (grey), as a pill with a dot. */
function StatusPill({ active }: { active: boolean }) {
  return (
    <Badge tone={active ? "success" : "neutral"} className="gap-1.5">
      <span aria-hidden className="size-1.5 rounded-full bg-current" />
      {active ? "Teaching" : "Left"}
    </Badge>
  );
}

/** What they can teach: the first three, then "+N" (the whole list on hover). */
function CanTeach({ names }: { names: string[] }) {
  if (names.length === 0) return <span className="text-foreground-muted">—</span>;
  const shown = names.slice(0, 3).join(", ");
  return (
    <span title={names.join(", ")} className="text-foreground">
      {shown}
      {names.length > 3 && <span className="font-semibold text-foreground-muted"> +{names.length - 3}</span>}
    </span>
  );
}

/** How many subjects a row names when it is only one class. */
const SUBJECTS_SHOWN = 3;

/** "Art, English, Hindi +2": the first few, then how many more. */
const some = (names: string[], most: number, between: string) => `${names.slice(0, most).join(", ")}${names.length > most ? `${between}+${names.length - most}` : ""}`;

/**
 * Whose class teacher they are, on a line of its own, and under it the classes they were given, side by side (2026-12-13, the owner: the
 * reference, then "show the class teacher and fill the blank space"): "Class 1 - EVS" ... then "+N more" (the rest on hover; the row opens
 * the teacher's page, which has them all). Always one line, so every row is the same height (ChipLine).
 */
function Classes({ teacher: t }: { teacher: Teacher }) {
  const alone = t.assignments.length === 1;
  const named = t.assignments.map((a) => ({
    key: `${a.academicYear.id}:${a.classId}:${a.sectionId ?? "-"}`,
    text: `${a.label} - ${some(a.subjectNames, alone ? SUBJECTS_SHOWN : 1, " ")}`,
    title: `${a.label} - ${a.subjectNames.join(", ")}`,
  }));
  return (
    <div className="flex h-[3.75rem] min-w-[18rem] flex-col items-start justify-center gap-2">
      {t.classTeacherOf.length > 0 && (
        <span title={`Class teacher - ${t.classTeacherOf.join(", ")}`} className={cn(CHIP, "max-w-full gap-1.5 border border-success-line bg-success-soft text-success")}>
          <UserRoundCheck className="size-3.5 shrink-0" aria-hidden />
          <span className="truncate">Class teacher - {t.classTeacherOf.join(", ")}</span>
        </span>
      )}
      {named.length === 0 ? (
        <span className="whitespace-nowrap text-foreground-muted">{t.classTeacherOf.length > 0 ? "No subject assigned yet" : "Nothing assigned yet"}</span>
      ) : (
        <ChipLine chips={named} label={`Classes of ${t.name}`} />
      )}
    </div>
  );
}

/**
 * The one control on a row: a pencil that opens Change teacher. Week, Give classes, Has left and Bring back are on the teacher's own page
 * (a row opens it), so the list stays quiet and never grows wider than the screen.
 */
function EditPencil({ teacher }: { teacher: Teacher }) {
  const can = useCan();
  const readOnly = useReadOnlyYear();
  if (readOnly || !can("teachers.edit") || !teacher.isActive) return null;
  return (
    <Link to={`/teachers/${teacher.id}/edit`} aria-label={`Edit ${teacher.name}`} title="Change teacher" className={iconLink}>
      <Pencil className="size-4" aria-hidden />
    </Link>
  );
}

/**
 * One teacher: who they are, how to reach them, what they can teach and their classes, and one pencil. The columns give way as the screen
 * narrows (Can teach below 1536px, Contact below 1280px: the mobile then goes under the name, Classes below 1024px; on a phone the pencil
 * too: a row still opens the teacher, and a teacher who has left says so under the name). The login, the days off and whether they teach
 * are on the teacher's own page, so the table keeps to what a school reads at a glance.
 */
function TeacherRow({ teacher: t, subjectName }: { teacher: Teacher; subjectName: Map<string, string> }) {
  const navigate = useNavigate();
  const about = t.designation;
  // The list a teacher was opened from: its tab (the teachers who left are the Inactive tab of the same page).
  const listHref = t.isActive ? "/teachers" : "/teachers?status=inactive";
  const listState = cameFrom(listHref, t.isActive ? "Active teachers" : "Inactive teachers");
  return (
    <tr
      onClick={(e) => {
        // The name and the pencil are links: let them do their own work instead of going twice.
        if (!(e.target as HTMLElement).closest("a, button")) navigate(`/teachers/${t.id}`, { state: listState });
      }}
      className="group cursor-pointer border-t border-surface-muted transition-colors first:border-t-0 hover:bg-background"
    >
      <td className="px-4 py-3 align-middle">
        <div className="flex items-center gap-3">
          <StudentAvatar name={t.name} seed={t.id} className={cn("transition-transform duration-200 group-hover:scale-105", !t.isActive && "opacity-60 grayscale")} />
          <div className="min-w-0 max-w-[13rem] sm:max-w-[18rem]">
            <Link
              to={`/teachers/${t.id}`}
              state={listState}
              className="block truncate font-bold text-foreground hover:text-primary-deep focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20"
            >
              {t.name}
            </Link>
            {about && <span className="block truncate text-xs text-foreground-muted">{about}</span>}
            {t.mobile && <span className="block text-xs text-foreground-muted xl:hidden">{formatMobile(t.mobile)}</span>}
            {!t.isActive && (
              <span className="mt-1 block">
                <StatusPill active={false} />
              </span>
            )}
            {/* Given login access and not signed up yet (2026-11-26): the invitation is still to be opened. */}
            {t.isActive && t.login?.pending && (
              <span className="mt-1 block">
                <LoginStatusBadge login={t.login} long />
              </span>
            )}
          </div>
        </div>
      </td>
      <td className="hidden px-4 py-3 align-middle xl:table-cell">
        {t.mobile || t.email ? (
          <span className="block min-w-0">
            {t.mobile && (
              <span className="flex items-center gap-2 whitespace-nowrap font-semibold text-foreground">
                <Phone className="size-3.5 shrink-0 text-foreground-muted" aria-hidden />
                {formatMobile(t.mobile)}
              </span>
            )}
            {t.email && (
              <span title={t.email} className="mt-0.5 flex items-center gap-2 text-xs text-foreground-muted">
                <Mail className="size-3.5 shrink-0" aria-hidden />
                <span className="max-w-[15rem] truncate">{t.email}</span>
              </span>
            )}
          </span>
        ) : (
          <span className="text-foreground-muted">—</span>
        )}
      </td>
      <td className="hidden min-w-[13rem] max-w-[16rem] px-4 py-3 align-middle 2xl:table-cell">
        <CanTeach names={t.subjectIds.map((id) => subjectName.get(id) ?? "A subject")} />
      </td>
      <td className="hidden px-4 py-3 align-middle lg:table-cell">
        <Classes teacher={t} />
      </td>
      <td className="hidden w-14 py-3 pl-2 pr-4 text-right align-middle sm:table-cell">
        <EditPencil teacher={t} />
      </td>
    </tr>
  );
}

/**
 * Teacher (the menu entry on top, `/teachers`), laid out like Infinity Medisetu's patient list: the title with Add teacher, four numbers
 * of the school (one request, not repeated by the filters), one line with the search and three dropdowns (Subject, Class,
 * Designation; no labels: each shows its name until something is picked), and the table (a row opens the teacher, the actions manage
 * them; Clear filters sits under it, by the count). The search (name, mobile, code, email, an older login's username) and every filter are a question to
 * the server, kept in the address. (Employment, gender, login and class-teacher filters were taken off at the user's request; the API
 * still takes them.)
 */
export default function TeacherDirectoryPage() {
  const can = useCan();
  // A year that is over is only looked at: no adding, uploading or changing teachers (the server refuses them too).
  const readOnly = useReadOnlyYear();
  const [params, setParams] = useSearchParams();
  // The tab that is open is the address's `?status=` (none = Active teachers); `all` is only for older links. `/teachers/inactive` leads here (InactiveTeachersRedirect).
  const status = oneOf(params.get("status"), ["active", "inactive", "all"] as const) ?? "active";
  const q = params.get("q") ?? "";
  const subject = params.get("subject") ?? "";
  const klass = params.get("class") ?? "";
  const designation = params.get("designation") ?? "";
  const asked = Number(params.get("page")) || 1;
  const limit = STUDENT_PAGE_SIZES.find((n) => String(n) === params.get("rows")) ?? STUDENT_PAGE_SIZES[0];

  const query: TeacherQuery = {
    status,
    ...(q.trim() ? { search: q.trim() } : {}),
    ...(subject ? { subjectId: subject } : {}),
    ...(klass ? { classId: klass } : {}),
    ...(designation ? { designation } : {}),
  };
  const res = useGetTeachersQuery(query);
  const summary = useGetTeacherSummaryQuery().data?.data;
  const subjects = useGetSubjectsQuery("active").data?.data.items ?? [];
  const classes = useGetStructureQuery().data?.data.classes ?? [];
  const subjectName = new Map(subjects.map((s) => [s.id, s.name]));

  // The search box waits until typing stops (300 ms), so a burst of typing is one request; Back shows what the address says.
  const [text, setText] = useState(q);
  const typing = useRef(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (!typing.current) setText(q);
  }, [q]);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  function change(patch: Record<string, string>) {
    const next = new URLSearchParams(params);
    // Anything else that changes starts again at the first page.
    if (!("page" in patch)) next.delete("page");
    for (const [key, value] of Object.entries(patch)) {
      if (value === "" || (key === "status" && value === "active")) next.delete(key);
      else next.set(key, value);
    }
    setParams(next, { replace: true });
  }
  // The search's timer goes off 300 ms after the last key: it calls the newest `change` (the address as it is then), so a dropdown
  // picked meanwhile stays.
  const latestChange = useRef(change);
  useEffect(() => {
    latestChange.current = change;
  });
  const filtered = FILTER_KEYS.some((k) => params.get(k));
  const clearFilters = () => change(Object.fromEntries(FILTER_KEYS.map((k) => [k, ""])));

  const teachers = res.data?.data.items ?? [];
  // The server sends the whole (filtered) list; the screen cuts it into pages.
  const totalPages = Math.max(1, Math.ceil(teachers.length / limit));
  const current = Math.min(Math.max(1, asked), totalPages);
  const shown = teachers.slice((current - 1) * limit, current * limit);
  const searching = filtered || q.trim() !== "" || status === "all";
  const designations = [...new Set([...(designation ? [designation] : []), ...DESIGNATIONS])];
  // The tabs, with the numbers the four counts already carry (no request of their own). A school with nobody on the rolls and nobody who left has none to choose from.
  const tabItems: PageTab<"active" | "inactive">[] = [
    { id: "active", label: "Active teachers", count: summary?.teaching },
    { id: "inactive", label: "Inactive", count: summary?.left },
  ];
  const showTabs = !summary || summary.teaching + summary.left > 0 || status === "inactive";

  return (
    <div className="space-y-6">
      <StudentFormHeader
        title="All Teachers"
        current="Teacher"
        crumbs={[{ label: "Dashboard", to: "/dashboard" }]}
        actions={
          <>
            {/* Like the students' header: Export (the list as Excel), Bulk upload (the teachers a school already has, from Excel), Add teacher. */}
            {can("teachers.export") && <ExportTeachersButton query={query} base="/teachers" />}
            {!readOnly && can("teachers.add") && (
              <Link to="/teachers/import" className={outlineLink}>
                <FileUp className="size-4" aria-hidden />
                Bulk upload
              </Link>
            )}
            {!readOnly && can("teachers.add") && (
              <Link to="/teachers/new" className={primaryLink}>
                <Plus className="size-4" aria-hidden />
                Add teacher
              </Link>
            )}
          </>
        }
      />

      <section aria-label="Teacher counts" className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatTile label="Teachers" value={summary?.teaching ?? null} icon={UsersRound} tone="primary" />
        <StatTile label="Class teachers" value={summary?.classTeachers ?? null} icon={UserRoundCheck} tone="success" />
        <StatTile label="Without classes" value={summary?.withoutClasses ?? null} icon={BookX} tone="warning" />
        <StatTile label="Have left" value={summary?.left ?? null} icon={UserRoundMinus} tone="navy" />
      </section>

      {/* Under the counts, above the filters (2026-11-22): the teachers who are here, and the ones who left. */}
      {showTabs && <PageTabs label="Which teachers to show" tabs={tabItems} value={status === "inactive" ? "inactive" : "active"} onChange={(next) => change({ status: next })} />}

      <TabPanel tab={status === "inactive" ? "inactive" : "active"} className="space-y-6">
      {/* The search and three filters stay together on a wide screen and wrap cleanly on narrower screens. */}
      <FilterBar label="Find teachers">
        <FilterSearch>
          <Input
            aria-label="Search teachers"
            icon={Search}
            maxLength={40}
            placeholder="Search teachers"
            value={text}
            onFocus={() => (typing.current = true)}
            onBlur={() => (typing.current = false)}
            onChange={(e) => {
              setText(e.target.value);
              window.clearTimeout(timer.current);
              const value = e.target.value;
              timer.current = window.setTimeout(() => latestChange.current({ q: value }), 300);
            }}
          />
        </FilterSearch>
        <FilterSelect id="teacher-filter-subject" name="Subject" all="All subjects" value={subject} options={subjects.map((s) => ({ value: s.id, label: s.name }))} onChange={(v) => change({ subject: v })} />
        <FilterSelect id="teacher-filter-class" name="Class" all="All classes" value={klass} options={classes.map((c) => ({ value: c.id, label: c.name }))} onChange={(v) => change({ class: v })} />
        <FilterSelect id="teacher-filter-designation" name="Designation" all="All designations" value={designation} options={designations.map((d) => ({ value: d, label: d }))} onChange={(v) => change({ designation: v })} />
      </FilterBar>

      {res.isLoading ? (
        <Skeleton className="h-64 rounded-2xl" />
      ) : res.error && !res.data ? (
        <Card className="flex flex-col items-center gap-3 py-10 text-center">
          <p className="text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the teachers."}</p>
          <Button variant="outline" onClick={() => res.refetch()}>
            Try again
          </Button>
        </Card>
      ) : teachers.length === 0 ? (
        searching ? (
          <StudentsNotice
            icon={SearchX}
            tone="navy"
            title="No teacher matches"
            actions={
              filtered ? (
                <Button variant="outline" onClick={clearFilters}>
                  Clear filters
                </Button>
              ) : undefined
            }
          />
        ) : (
          <StudentsNotice icon={UsersRound} tone="primary" title={status === "inactive" ? "No teachers have left" : "No teachers yet"} />
        )
      ) : (
        <div className={cn("overflow-hidden rounded-[var(--radius-card)] border border-border bg-surface shadow-card transition-opacity", res.isFetching && "opacity-70")}>
          <div className="overflow-x-auto">
            <table aria-label="Teachers" aria-busy={res.isFetching || undefined} className="w-full border-collapse text-sm">
              <thead className="border-b border-border bg-background">
                <tr>
                  <th scope="col" className={TH}>
                    Teacher
                  </th>
                  <th scope="col" className={cn(TH, "hidden xl:table-cell")}>
                    Contact
                  </th>
                  <th scope="col" className={cn(TH, "hidden 2xl:table-cell")}>
                    Can teach
                  </th>
                  <th scope="col" className={cn(TH, "hidden w-full lg:table-cell")}>
                    Classes & subjects
                  </th>
                  <th scope="col" className={cn(TH, "hidden w-14 pr-4 text-right sm:table-cell")}>
                    Action
                  </th>
                </tr>
              </thead>
              <tbody>
                {shown.map((t) => (
                  <TeacherRow key={t.id} teacher={t} subjectName={subjectName} />
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex min-h-14 items-center justify-between gap-3 border-t border-border px-4 py-2">
            <div className="min-w-0 flex-1">
              <StudentPager
                noun="teacher"
                page={{ page: current, limit, total: teachers.length, totalPages, items: shown }}
                limit={limit}
                onPage={(next) => change({ page: next === 1 ? "" : String(next) })}
                onLimit={(next) => change({ rows: next === STUDENT_PAGE_SIZES[0] ? "" : String(next) })}
              />
            </div>
            {filtered && (
              <Button variant="ghost" size="sm" onClick={clearFilters}>
                <FilterX className="size-4" aria-hidden />
                Clear filters
              </Button>
            )}
          </div>
        </div>
      )}
      </TabPanel>
    </div>
  );
}
