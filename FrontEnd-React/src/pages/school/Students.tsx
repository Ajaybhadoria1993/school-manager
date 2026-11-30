import { useState } from "react";
import { Link } from "react-router";
import {
  Armchair,
  CalendarX2,
  Download,
  FileUp,
  FolderTree,
  GraduationCap,
  HelpCircle, KeyRound,
  SearchX,
  ShieldAlert,
  UserPlus,
  UserX,
  UsersRound,
  X,
} from "lucide-react";
import { useReadOnlyYear } from "../../hooks/useReadOnlyYear";
import { useStudentFilters, type StudentTab } from "../../hooks/useStudentFilters";
import { useToast } from "../../components/ui/toast-context";
import { useCan } from "../../hooks/useCan";
import { ParentLoginsDialog } from "../../components/students/logins/ParentLogins";
import type { ParentLoginsTarget } from "../../types";
import { useGetStructureQuery } from "../../redux/api/academicsApi";
import { useDownloadSheetMutation, useGetCapacityQuery, useGetStudentsQuery } from "../../redux/api/studentsApi";
import { getApiError } from "../../utils/apiErrors";
import { cn } from "../../utils/helpers";
import { KpiCard } from "../../components/dashboard/school/KpiCard";
import { StudentCard } from "../../components/students/StudentCard";
import { StudentPager } from "../../components/students/StudentPager";
import { StudentTable, StudentTableSkeleton } from "../../components/students/StudentTable";
import { StudentToolbar } from "../../components/students/StudentToolbar";
import { StudentsGuide } from "../../components/students/StudentsGuide";
import { StudentsNotice } from "../../components/students/StudentsNotice";
import { InactiveStudentsList } from "../../components/students/status/InactiveStudentsList";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { InfoTip, WithTip } from "../../components/ui/Hint";
import { PageTabs, type PageTab } from "../../components/ui/PageTabs";
import { Skeleton } from "../../components/ui/Skeleton";
import { TabPanel } from "../../components/ui/TabPanel";
import { admitLink, importLink } from "../../utils/students";
import { DeactivateDialog } from "../../components/students/status/DeactivateDialog";

const GUIDE_KEY = "edushiksha.students.guide-closed";

function readGuideClosed(): boolean {
  try {
    return localStorage.getItem(GUIDE_KEY) === "1";
  } catch {
    return false;
  }
}
function rememberGuideClosed(closed: boolean) {
  try {
    if (closed) localStorage.setItem(GUIDE_KEY, "1");
    else localStorage.removeItem(GUIDE_KEY);
  } catch {
    // No storage (a private window): the guide simply shows again next time.
  }
}

/** The main button of the page: a link that looks like the app's primary button. */
const plainLink =
  "inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-[0_4px_10px_-2px_rgb(37_99_235/0.4)] transition-all duration-150 hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20";
/** The one main button of the page (Add student): orange, as in the reference pictures. */
const orangeLink =
  "inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-orange px-4 text-sm font-semibold text-white shadow-[0_4px_10px_-2px_rgb(245_158_11/0.45)] transition-all duration-150 hover:bg-orange-hover focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-orange/25";
/** A second button of the page as a link, in the outline look of `Button variant="outline"`. */
const outlineLink =
  "inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-border bg-surface px-4 text-sm font-semibold text-foreground shadow-sm transition-all duration-150 hover:border-[#cbd5e1] hover:bg-background focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20";

/**
 * Students (`/school/students`): this academic year's students, as a table or as colourful cards (the List / Grid
 * switch), searched, filtered by class and section, sorted and paged by the server. A plain header (the title and the page's two
 * buttons), the tiles, the tabs (Active students, New admissions, Inactive: under the tiles, above the filters), one row of
 * filters, the students, and the pages. Three reads, each once: the page of students, how full each
 * section is (the tiles and the counts in the dropdowns), and the class layout (the dropdowns' names, shared with the Classes page).
 * The search, the class, the section, the sort, the page and the view are kept in the address.
 */
export default function StudentsPage() {
  const { filters, query, active, change, clear } = useStudentFilters();
  const can = useCan();
  // A year that is over is only looked at (the server refuses a change in it too).
  const readOnly = useReadOnlyYear();
  // The Inactive tab is for the people the school allowed to make students inactive; the address of a tab one may not see shows the active list.
  const canSeeInactive = can("students.status");
  const tab: StudentTab = filters.tab === "inactive" && !canSeeInactive ? "active" : filters.tab;
  const structureRes = useGetStructureQuery();
  const capacityRes = useGetCapacityQuery();
  // The Inactive tab has a list of its own: this one is not read while it is open.
  const listRes = useGetStudentsQuery(query, { skip: tab === "inactive" });
  // The page where the school chooses its fields and the Excel's columns is for the people allowed students.settings.
  const choosesFields = can("students.settings");
  // A person who may export but does not run the school gets the file at once (the Export page is where the school chooses its fields).
  const [download, { isLoading: exporting }] = useDownloadSheetMutation();
  const { push } = useToast();
  const [guideChoice, setGuideChoice] = useState<boolean | null>(null);
  // The students ticked to be made inactive (only those of the page on screen count, so a tick on another page is never sent).
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const [asking, setAsking] = useState(false);
  // Whose parents are being given a login (the window that asks and makes them).
  const [logins, setLogins] = useState<ParentLoginsTarget | null>(null);
  const mayStatus = !readOnly && can("students.status");
  const mayLogins = !readOnly && can("students.add");

  const structure = structureRes.data?.data;
  const capacity = capacityRes.data?.data;
  const page = listRes.data?.data;
  const firstLoad = !structure || !capacity || (tab !== "inactive" && !page);
  const failed = structureRes.error ?? capacityRes.error ?? listRes.error;

  const noYear = (capacity && !capacity.academicYear) || (page && !page.academicYear);
  const total = capacity?.totals.students ?? 0;
  const guideOpen = guideChoice ?? (!readGuideClosed() && total === 0);
  // The tabs, with the counts the read of the seats already carries. A school with nobody on the rolls and nobody inactive has none to choose from.
  const tabItems: PageTab<StudentTab>[] = [
    { id: "active", label: "Active students", count: total },
    { id: "new", label: "New admissions", count: capacity?.totals.newAdmissions ?? 0 },
    ...(canSeeInactive ? [{ id: "inactive" as const, label: "Inactive", count: capacity?.totals.inactive ?? 0 }] : []),
  ];
  const showTabs = total > 0 || (canSeeInactive && (capacity?.totals.inactive ?? 0) > 0) || tab !== "active";
  const toggleGuide = () => {
    rememberGuideClosed(guideOpen);
    setGuideChoice(!guideOpen);
  };

  async function exportNow() {
    const params = Object.fromEntries(Object.entries({ q: query.q, classId: query.classId, sectionId: query.sectionId }).filter((e): e is [string, string] => !!e[1]));
    try {
      await download({ url: "/students/export", params, fallbackName: "students.xlsx" }).unwrap();
      push("success", "The students file is downloaded");
    } catch (err) {
      push("error", getApiError(err)?.message ?? "Could not download the students.");
    }
  }

  /** The Export page gets the students the list shows (its search, class and section; every page). */
  const exportSearch = new URLSearchParams(
    Object.entries({ q: query.q, class: query.classId, section: query.sectionId }).filter((e): e is [string, string] => !!e[1])
  ).toString();

  const chosen = (page?.items ?? []).filter((s) => ticked.has(s.id));
  const selection = {
    selected: ticked,
    onToggle: (id: string) =>
      setTicked((now) => {
        const next = new Set(now);
        if (!next.delete(id)) next.add(id);
        return next;
      }),
    onToggleAll: (on: boolean) => setTicked(on ? new Set((page?.items ?? []).map((s) => s.id)) : new Set()),
  };

  const classesWithStudents = capacity?.classes.filter((c) => c.enrolled > 0).length ?? 0;
  const year = capacity?.academicYear?.name ?? page?.academicYear?.name ?? null;
  const selectedClass = structure?.classes.find((klass) => klass.id === filters.classId);
  const selectedSection = capacity?.sections.find((section) => section.sectionId === filters.sectionId);
  const selectedClassStudents = capacity?.classes.find((klass) => klass.classId === filters.classId)?.enrolled ?? 0;
  const selectedStudentCount = filters.q.trim()
    ? page?.total ?? 0
    : filters.sectionId
      ? selectedSection?.enrolled ?? 0
      : filters.classId
        ? selectedClassStudents
        : total;
  const selectedClassesWithStudents = filters.classId
    ? Number(filters.sectionId ? (selectedSection?.enrolled ?? 0) > 0 : selectedClassStudents > 0)
    : classesWithStudents;
  const selectedSections = (capacity?.sections ?? []).filter(
    (section) =>
      (!filters.classId || section.classId === filters.classId) &&
      (!filters.sectionId || section.sectionId === filters.sectionId),
  );
  const selectedLimitedSections = selectedSections.filter((section) => section.capacity !== null);
  const selectedSeatCapacity = selectedLimitedSections.reduce((sum, section) => sum + (section.capacity ?? 0), 0);
  const selectedSeatsLeft = selectedLimitedSections.reduce((sum, section) => sum + (section.seatsLeft ?? 0), 0);
  const unsectionedClassSeatsLeft =
    selectedClass?.sections.length === 0 && selectedClass.capacity !== null
      ? Math.max(0, selectedClass.capacity - selectedClassStudents)
      : null;
  const hasClassScope = !!filters.classId;
  const seatsLeft = hasClassScope
    ? selectedClass?.sections.length === 0
      ? unsectionedClassSeatsLeft
      : selectedLimitedSections.length > 0
        ? selectedSeatsLeft
        : null
    : capacity?.totals.seatsLeft ?? 0;
  const fullSections = hasClassScope
    ? selectedLimitedSections.filter((section) => section.seatsLeft === 0).length
    : capacity?.totals.fullSections ?? 0;
  const selectedSectionName = selectedClass?.sections.find((section) => section.id === filters.sectionId)?.name;
  const studentScopeName = selectedClass
    ? selectedClass.name + (selectedSectionName ? " · Section " + selectedSectionName : "")
    : undefined;
  const studentHint = filters.q.trim()
    ? "Matching" + (studentScopeName ? " " + studentScopeName : "") + " students"
    : studentScopeName
      ? "In " + studentScopeName
      : year
        ? "In " + year
        : "This year";
  const classesHint = selectedClass ? "In " + (studentScopeName ?? selectedClass.name) : "Of " + (structure?.classes.length ?? 0) + " classes";
  const seatsHint = filters.sectionId
    ? selectedSection
      ? selectedSection.capacity === null
        ? "No seat limit"
        : "Of " + selectedSection.capacity + " seats in section"
      : "Section not found"
    : filters.classId
      ? !selectedClass
        ? "Class not found"
        : selectedClass.sections.length === 0
          ? selectedClass.capacity !== null
            ? "Of " + selectedClass.capacity + " seats in class"
            : "Set seats for this class"
          : selectedSeatCapacity > 0
            ? "Of " + selectedSeatCapacity + " seats in sections"
            : "Set seats on this class's sections"
      : (capacity?.totals.seats ?? 0) > 0
        ? "Of " + capacity?.totals.seats + " seats"
        : "Set seats on your sections";

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <h1 className="text-page-heading">Students</h1>
            <InfoTip label="What does this page show?">
              The students of the current academic year, with the class and section they sit in this year. Last year's class stays in the student's own page.
            </InfoTip>
          </div>
          <p className="mt-0.5 text-sm text-foreground-muted">
            {year ? `View and manage every student of ${year}.` : "View and manage the students of your school."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <WithTip tip="A short explanation of how students, parents and classes fit together.">
            <Button variant="outline" onClick={toggleGuide} aria-pressed={guideOpen}>
              <HelpCircle className="size-4" aria-hidden />
              Guide
            </Button>
          </WithTip>
          {/* The same buttons whether the school has students or not: with nobody yet, Export is where its fields are chosen. */}
          {!noYear && can("students.export") && (
            <WithTip
              tip={
                total === 0
                  ? "Choose your school's fields (on / off, mandatory), their headings and order, and see the Excel before it has any students."
                  : active
                    ? "The students this search and class show, as an Excel file. Choose your school's fields (on / off, mandatory), their headings and order, and see it first."
                    : "Every student of this year as an Excel file. Choose your school's fields (on / off, mandatory), their headings and order, and see it first."
              }
            >
              {choosesFields ? (
                <Link to={{ pathname: "/school/students/export", search: exportSearch }} className={outlineLink}>
                  <Download className="size-4" aria-hidden />
                  Export
                </Link>
              ) : (
                <Button variant="outline" onClick={() => void exportNow()} loading={exporting}>
                  <Download className="size-4" aria-hidden />
                  Export
                </Button>
              )}
            </WithTip>
          )}
          {!noYear && !readOnly && can("students.add") && (
            <WithTip tip="Bring in many students at once from Excel: the sample file or your school's own sheet.">
              <Link to={importLink({ classId: filters.classId, sectionId: filters.sectionId })} className={outlineLink}>
                <FileUp className="size-4" aria-hidden />
                Bulk upload
              </Link>
            </WithTip>
          )}
          {!noYear && mayLogins && total > 0 && (
            <WithTip tip="A username and password for every parent who has none, as an Excel sheet to hand out.">
              <Button variant="outline" onClick={() => setLogins({ all: true })}>
                <KeyRound className="size-4" aria-hidden />
                Parent logins
              </Button>
            </WithTip>
          )}
          {!noYear && !readOnly && can("students.add") && (
            <WithTip tip="Opens the admission form: the student, the class and section (the one chosen in the list, if any), a parent and the address.">
              <Link to={admitLink({ classId: filters.classId, sectionId: filters.sectionId })} className={orangeLink}>
                <UserPlus className="size-4" aria-hidden />
                Add student
              </Link>
            </WithTip>
          )}
        </div>
      </header>

      {guideOpen && <StudentsGuide onClose={toggleGuide} />}

      {failed && firstLoad ? (
        <Card className="flex flex-col items-center gap-3 py-12 text-center">
          <p className="text-sm text-danger">{getApiError(failed)?.message ?? "Could not load the students."}</p>
          <Button
            variant="outline"
            onClick={() => {
              void structureRes.refetch();
              void capacityRes.refetch();
              void listRes.refetch();
            }}
          >
            Try again
          </Button>
        </Card>
      ) : firstLoad ? (
        <div className="space-y-6" aria-busy="true">
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-32 rounded-2xl" />
            ))}
          </div>
          <Skeleton className="h-10 rounded-lg" />
          <StudentTableSkeleton />
        </div>
      ) : noYear ? (
        <StudentsNotice
          icon={CalendarX2}
          tone="warning"
          title="Your school has no current academic year yet"
          actions={
            <Link to="/dashboard" className={plainLink}>
              Go to the dashboard
            </Link>
          }
        >
          <p>Students are admitted into a class and section of an academic year, so the year comes first.</p>
          <p>Set it up once on the dashboard (the "Set up your current academic year" card); then come back here.</p>
        </StudentsNotice>
      ) : (
        <>
          {/* Order of the page: the tiles (Active students only), the tabs, then the filter row and the list of the open tab. */}
          {tab === "active" && (
            <section aria-label="Students at a glance" className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              <KpiCard index={0} label="Students" value={selectedStudentCount} hint={studentHint} icon={GraduationCap} tone="primary" />
              <KpiCard
                index={1}
                label="Classes with students"
                value={selectedClassesWithStudents}
                hint={classesHint}
                icon={FolderTree}
                tone="success"
              />
              <KpiCard
                index={2}
                label="Seats left"
                value={seatsLeft}
                hint={seatsHint}
                icon={Armchair}
                tone="warning"
              />
              <KpiCard index={3} label="Full sections" value={fullSections} hint={hasClassScope ? "In " + (studentScopeName ?? selectedClass?.name ?? "selected class") : "With no seat left"} icon={ShieldAlert} tone="danger" />
            </section>
          )}

          {showTabs && <PageTabs label="Which students to show" tabs={tabItems} value={tab} onChange={(next) => change({ tab: next })} />}

          <TabPanel tab={tab}>
          {tab === "inactive" ? (
            <InactiveStudentsList />
          ) : (
            <>
          {structure.classes.length === 0 ? (
            <StudentsNotice
              icon={FolderTree}
              tone="success"
              title="Add your classes first"
              actions={
                <Link to="/school-class" className={plainLink}>
                  Open Classes
                </Link>
              }
            >
              <p>A student is admitted into a class (and a section, if the class is split into sections).</p>
              <p>Your school has no classes yet: create them on the Classes page, then add your first student here.</p>
            </StudentsNotice>
          ) : total === 0 ? (
            <StudentsNotice
              icon={UsersRound}
              tone="primary"
              title="No students yet"
              actions={
                <>
                  {!readOnly && can("students.add") && (
                    <Link to="/school/students/new" className={orangeLink}>
                      <UserPlus className="size-4" aria-hidden />
                      Add your first student
                    </Link>
                  )}
                  {can("classes.manage") && (
                    <Link to="/school-class" className={outlineLink}>
                      <FolderTree className="size-4" aria-hidden />
                      Check your classes and sections
                    </Link>
                  )}
                </>
              }
            />
          ) : (
            <section aria-label="Find and read the students" className="space-y-4">
              <StudentToolbar filters={filters} active={active} structure={structure} onChange={change} onClear={clear} />

              {page && page.items.length === 0 && tab === "new" && !active ? (
                <StudentsNotice icon={UserPlus} tone="primary" title="No new admissions this year" />
              ) : page && page.items.length === 0 ? (
                <StudentsNotice
                  icon={SearchX}
                  tone="navy"
                  title="Nobody matches"
                  actions={
                    <Button variant="outline" onClick={clear}>
                      Clear the search and the class
                    </Button>
                  }
                >
                  <p>No student of this year matches {filters.q ? `"${filters.q}"` : "these filters"}.</p>
                </StudentsNotice>
              ) : !page ? null : filters.view === "table" ? (
                <>
                  {chosen.length > 0 && (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/30 bg-primary-soft/60 px-4 py-2.5">
                      <p className="text-sm font-semibold text-primary-deep">{chosen.length} selected</p>
                      <div className="flex items-center gap-2">
                        <Button variant="outline" onClick={() => setTicked(new Set())}>
                          <X className="size-4" aria-hidden />
                          Clear
                        </Button>
                        {mayLogins && (
                          <Button variant="outline" onClick={() => setLogins({ studentIds: chosen.map((s) => s.id) })}>
                            <KeyRound className="size-4" aria-hidden />
                            Make parent logins
                          </Button>
                        )}
                        {mayStatus && (
                          <Button onClick={() => setAsking(true)}>
                            <UserX className="size-4" aria-hidden />
                            Make inactive
                          </Button>
                        )}
                      </div>
                    </div>
                  )}
                  <StudentTable students={page.items} loading={listRes.isFetching} selection={mayStatus || mayLogins ? selection : undefined} />
                </>
              ) : (
                <ul
                  aria-label="Students"
                  aria-busy={listRes.isFetching || undefined}
                  className={cn("grid gap-4 md:grid-cols-2 xl:grid-cols-3", listRes.isFetching && "opacity-70 transition-opacity")}
                >
                  {page.items.map((student, index) => (
                    <StudentCard key={student.id} student={student} index={index} />
                  ))}
                </ul>
              )}

              {page && <StudentPager page={page} limit={filters.limit} onPage={(p) => change({ page: p })} onLimit={(limit) => change({ limit })} />}
            </section>
          )}
            </>
          )}
          </TabPanel>
        </>
      )}

      {asking && chosen.length > 0 && <DeactivateDialog students={chosen} onClose={() => setAsking(false)} onDone={() => setTicked(new Set())} />}
      {logins && <ParentLoginsDialog target={logins} onClose={() => setLogins(null)} />}
    </div>
  );
}
