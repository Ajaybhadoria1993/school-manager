import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import { Check, ChevronLeft, ChevronRight, Eye, Search, UserCheck, X } from "lucide-react";
import { PickupDialog } from "../../components/studentPickup/PickupDialog";
import { PickupPreview, type PickupView } from "../../components/studentPickup/PickupPreview";
import type { PickupStudent, StudentPickupRecord } from "../../types";
import { useGetPickupClassesQuery, useGetPickupRegisterQuery, useGetPickupStudentsQuery } from "../../redux/api/studentPickupApi";
import { getApiError } from "../../utils/apiErrors";
import { formatDateTime } from "../../utils/status";
import { todayInIndia } from "../../utils/students";
import { useAuth } from "../../hooks/useAuth";
import { canStudentPickup } from "../../utils/permissions";
import { Button } from "../../components/ui/Button";
import { Card, CardContent } from "../../components/ui/Card";
import { Field } from "../../components/ui/Field";
import { Input } from "../../components/ui/Input";
import { PageHeader } from "../../components/ui/PageHeader";
import { PageTabs, type PageTab } from "../../components/ui/PageTabs";
import { Select } from "../../components/ui/Select";
import { Skeleton } from "../../components/ui/Skeleton";
import { TabPanel } from "../../components/ui/TabPanel";
import { sectionedName } from "../../utils/academics";
import { StudentTags } from "../../components/students/StudentTags";

const PAGE_SIZE = 25;
/** The "All classes" and "All sections" choice (the Select keeps "" for nothing chosen). */
const ALL = "all";
type Tab = "students" | "register";

function usePageFilters() {
  const [params, setParams] = useSearchParams();
  const tab: Tab = params.get("tab") === "register" ? "register" : "students";
  const q = params.get("q") ?? "";
  const classId = params.get("classId") ?? "";
  const sectionId = params.get("sectionId") ?? "";
  const page = Math.max(1, Number(params.get("page") ?? 1) || 1);
  const date = params.get("date") ?? todayInIndia();
  const updateMany = (values: Record<string, string>, resetPage = false) => {
    setParams((current) => {
      const next = new URLSearchParams(current);
      for (const [key, value] of Object.entries(values)) {
        if (value) next.set(key, value);
        else next.delete(key);
      }
      if (resetPage) next.delete("page");
      return next;
    }, { replace: true });
  };
  const update = (key: string, value: string, resetPage = false) => updateMany({ [key]: value }, resetPage);
  return { tab, q, classId, sectionId, page, date, update, updateMany };
}

function Pager({ page, totalPages, onPage }: { page: number; totalPages: number; onPage: (page: number) => void }) {
  if (totalPages <= 1) return null;
  return (
    <div className="flex items-center justify-between border-t border-border px-5 py-3 text-sm text-foreground-muted">
      <span>Page {page} of {totalPages}</span>
      <div className="flex gap-2">
        <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)}><ChevronLeft className="size-4" /> Previous</Button>
        <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => onPage(page + 1)}>Next <ChevronRight className="size-4" /></Button>
      </div>
    </div>
  );
}

function placeLabel(student: PickupStudent) {
  if (!student.place) return "Class not assigned";
  return `${sectionedName(student.place.className, student.place.sectionName, student.place.sectionCount)}${student.place.rollNumber ? ` · Roll ${student.place.rollNumber}` : ""}`;
}

function timeOnly(value: string) {
  return new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }).format(new Date(value));
}

function Filters({
  q, classId, sectionId, classes, onSearch, onClass, onSection, onClear, date, onDate, showClassFilters = true,
}: {
  q: string;
  classId: string;
  sectionId: string;
  classes: { id: string; name: string; sections: { id: string; name: string }[] }[];
  onSearch: (value: string) => void;
  onClass: (value: string) => void;
  onSection: (value: string) => void;
  onClear: () => void;
  date?: string;
  onDate?: (value: string) => void;
  showClassFilters?: boolean;
}) {
  const pickedClass = classes.find((item) => item.id === classId);
  // "All classes" / "All sections" are choices of their own (2026-12-27, the owner): choosing one takes the filter away, no Clear needed.
  const classOptions = [{ value: ALL, label: "All classes" }, ...classes.map(({ id, name }) => ({ value: id, label: name }))];
  const sectionOptions = [{ value: ALL, label: "All sections" }, ...(pickedClass?.sections ?? []).map(({ id, name }) => ({ value: id, label: name }))];
  const hasFilter = !!(q || classId || sectionId);
  return (
    <div className={`grid gap-3 border-b border-border p-4 sm:items-end ${showClassFilters ? (date ? "sm:grid-cols-[190px_minmax(220px,1fr)_minmax(160px,220px)_minmax(140px,180px)_auto]" : "sm:grid-cols-[minmax(220px,1fr)_minmax(160px,220px)_minmax(140px,180px)_auto]") : (date ? "sm:grid-cols-[190px_minmax(220px,1fr)_auto]" : "sm:grid-cols-[minmax(220px,1fr)_auto]")}`}>
      {date && <Field id="pickup-date" label="Register date"><Input id="pickup-date" type="date" value={date} onChange={(event) => onDate?.(event.target.value)} /></Field>}
      <Field id="pickup-search" label="Find a student" optional>
        <Input id="pickup-search" value={q} onChange={(event) => onSearch(event.target.value)} placeholder="Name or admission number" icon={Search} />
      </Field>
      {showClassFilters && <>
        <Field id="pickup-class" label="Class" optional>
          <Select id="pickup-class" value={classId || ALL} onChange={(v) => onClass(v === ALL ? "" : v)} placeholder="All classes" options={classOptions} />
        </Field>
        {(pickedClass?.sections.length ?? 0) > 1 && (
          <Field id="pickup-section" label="Section" optional>
            <Select id="pickup-section" value={sectionId || ALL} onChange={(v) => onSection(v === ALL ? "" : v)} placeholder="All sections" options={sectionOptions} />
          </Field>
        )}
      </>}
      {hasFilter && <Button variant="ghost" size="sm" className="mb-0.5" onClick={onClear}><X className="size-4" /> Clear</Button>}
    </div>
  );
}

/** A register row as the Preview shows it. */
const viewOfRecord = (row: StudentPickupRecord): PickupView => ({
  id: row.id,
  studentName: row.studentName,
  admissionNumber: row.admissionNumber,
  classLabel: `${sectionedName(row.className, row.sectionName, row.sectionCount)}${row.rollNumber ? ` · Roll ${row.rollNumber}` : ""}`,
  pickedUpByName: row.pickedUpByName,
  relation: row.relation,
  byParent: !!row.byParent,
  mobile: row.mobile,
  note: row.note,
  hasPhoto: row.hasPhoto,
  releasedByName: row.releasedByName,
  releasedAt: row.releasedAt,
});

/** Today's pickup of a row of the student list as the Preview shows it; null while the child is not picked up. */
function viewOfStudent(student: PickupStudent): PickupView | null {
  const p = student.pickup;
  if (!p.pickedUp || !p.id || !p.releasedAt) return null;
  return {
    id: p.id,
    studentName: student.name,
    admissionNumber: student.admissionNumber,
    classLabel: placeLabel(student),
    pickedUpByName: p.pickedUpByName ?? "",
    relation: p.relation ?? "",
    byParent: !!p.byParent,
    mobile: p.mobile ?? null,
    note: p.note ?? null,
    hasPhoto: !!p.hasPhoto,
    releasedByName: p.releasedByName ?? "",
    releasedAt: p.releasedAt,
  };
}

function PickupRegisterRow({ row, onPreview }: { row: StudentPickupRecord; onPreview: (view: PickupView) => void }) {
  return (
    <tr className="border-t border-border/70 align-top">
      <td className="px-5 py-3.5">
        <p className="font-semibold text-foreground">{row.studentName}<StudentTags id={row.studentId} /></p>
        <p className="mt-0.5 text-xs text-foreground-muted">{row.admissionNumber} · {row.academicYearName}</p>
      </td>
      <td className="px-5 py-3.5 text-sm text-foreground-muted">{sectionedName(row.className, row.sectionName, row.sectionCount)}{row.rollNumber ? ` · Roll ${row.rollNumber}` : ""}</td>
      <td className="px-5 py-3.5">
        <p className="font-medium text-foreground">
          {row.pickedUpByName}
          {row.byParent && <span className="ml-1.5 rounded-full bg-success-soft px-2 py-0.5 text-[11px] font-semibold text-success">Parent</span>}
        </p>
        <p className="mt-0.5 text-xs text-foreground-muted">{row.relation}{row.mobile ? ` · ${row.mobile}` : ""}</p>
        {row.note && <p className="mt-1 max-w-xs text-xs text-foreground-muted">{row.note}</p>}
      </td>
      <td className="px-5 py-3.5 text-sm text-foreground-muted"><p>{formatDateTime(row.releasedAt)}</p><p className="mt-0.5 text-xs">Recorded by {row.releasedByName}</p></td>
      <td className="px-5 py-3.5 text-right">
        <Button variant="outline" size="sm" onClick={() => onPreview(viewOfRecord(row))}><Eye className="size-4" aria-hidden /> Preview</Button>
      </td>
    </tr>
  );
}

export default function StudentPickupPage() {
  const filters = usePageFilters();
  const [, setParams] = useSearchParams();
  const { user } = useAuth();
  const canUseQueue = canStudentPickup(user, "pickup.view");
  const canRecordPickup = canStudentPickup(user, "pickup.release");
  const canSeeRegister = canStudentPickup(user, "pickup.register");
  const activeTab: Tab = !canUseQueue ? "register" : filters.tab === "register" && canSeeRegister ? "register" : "students";
  const [searchText, setSearchText] = useState(filters.q);
  // The Pickup window: from the header (find the child) or from a row's Release (that child).
  const [picking, setPicking] = useState<{ student: PickupStudent | null } | null>(null);
  // Preview of a pickup: its details and the photo of the person, when one was taken (2026-12-27).
  const [preview, setPreview] = useState<PickupView | null>(null);
  const classesRes = useGetPickupClassesQuery(undefined, { skip: !canUseQueue });
  const classes = classesRes.data?.data.items ?? [];
  const listQuery = { q: filters.q || undefined, classId: filters.classId || undefined, sectionId: filters.sectionId || undefined, page: filters.page, limit: PAGE_SIZE };
  const studentsRes = useGetPickupStudentsQuery(listQuery, { skip: activeTab !== "students" });
  const registerQuery = { ...listQuery, date: filters.date };
  const registerRes = useGetPickupRegisterQuery(registerQuery, { skip: activeTab !== "register" || !canSeeRegister });
  const studentPage = studentsRes.data?.data;
  const register = registerRes.data?.data;
  const failed = activeTab === "students" ? studentsRes.error : registerRes.error;
  const busy = activeTab === "students" ? studentsRes.isLoading : registerRes.isLoading;

  useEffect(() => setSearchText(filters.q), [filters.q]);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setParams((current) => {
        const next = new URLSearchParams(current);
        if (searchText.trim()) next.set("q", searchText.trim());
        else next.delete("q");
        next.delete("page");
        return next;
      }, { replace: true });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchText, setParams]);

  const tabs: PageTab<Tab>[] = [
    // A count only for the tab that was read (the other one is not asked for, so it is not shown as 0).
    ...(canUseQueue ? [{ id: "students" as const, label: "Student list", count: studentPage?.total }] : []),
    ...(canSeeRegister ? [{ id: "register" as const, label: "Pickup register", count: register?.total }] : []),
  ];

  function selectTab(tab: Tab) {
    setParams((current) => {
      const next = new URLSearchParams(current);
      if (tab === "students") next.delete("tab");
      else next.set("tab", tab);
      next.delete("page");
      return next;
    }, { replace: true });
  }

  function clearFilters() {
    setSearchText("");
    filters.updateMany({ q: "", classId: "", sectionId: "" }, true);
  }

  const filterProps = {
    q: searchText,
    classId: filters.classId,
    sectionId: filters.sectionId,
    classes,
    onSearch: setSearchText,
    onClass: (value: string) => filters.updateMany({ classId: value, sectionId: "" }, true),
    onSection: (value: string) => filters.update("sectionId", value, true),
    onClear: clearFilters,
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Student pickup"
        description={canUseQueue ? "Find a student and record who collected them. The register keeps each pickup with its date and time." : "Review the school's pickup register by date and student."}
        actions={
          canRecordPickup && (
            <Button variant="accent" onClick={() => setPicking({ student: null })}>
              <UserCheck className="size-4" aria-hidden /> Pickup
            </Button>
          )
        }
      />
      {tabs.length > 1 && <PageTabs label="Student pickup pages" tabs={tabs} value={activeTab} onChange={selectTab} />}

      <TabPanel tab={activeTab} className="space-y-4">
        {activeTab === "students" ? (
          <Card>
            <Filters {...filterProps} showClassFilters={canUseQueue} />
            {busy ? (
              <CardContent className="space-y-3 pt-5"><Skeleton className="h-14" /><Skeleton className="h-14" /><Skeleton className="h-14" /></CardContent>
            ) : failed ? (
              <CardContent className="py-12 text-center text-sm text-danger">{getApiError(failed)?.message ?? "Could not load students."}</CardContent>
            ) : !studentPage?.academicYear ? (
              <CardContent className="py-12 text-center"><p className="font-semibold">No current academic year</p><p className="mt-1 text-sm text-foreground-muted">Ask the school admin to set up the current academic year first.</p></CardContent>
            ) : studentPage.items.length === 0 ? (
              <CardContent className="py-12 text-center"><p className="font-semibold">No students found</p><p className="mt-1 text-sm text-foreground-muted">Try another name, admission number, class or section.</p></CardContent>
            ) : (
              <>
                <div className="relative overflow-x-auto">
                  <table className="w-full min-w-[720px] text-left">
                    <thead className="bg-background text-xs font-semibold text-foreground-muted"><tr><th className="px-5 py-3">Student</th><th className="px-5 py-3">Class</th><th className="px-5 py-3">Pickup status</th><th className="px-5 py-3 text-right">Action</th></tr></thead>
                    <tbody>
                      {studentPage.items.map((student) => (
                        <tr key={student.id} className="border-t border-border/70">
                          <td className="px-5 py-3.5"><p className="font-semibold text-foreground">{student.name}<StudentTags id={student.id} /></p><p className="mt-0.5 text-xs text-foreground-muted">{student.admissionNumber}{student.fatherName ? ` · Father: ${student.fatherName}` : ""}</p></td>
                          <td className="px-5 py-3.5 text-sm text-foreground-muted">{placeLabel(student)}</td>
                          <td className="px-5 py-3.5">
                            {student.pickup.pickedUp ? <span className="inline-flex items-center gap-1.5 rounded-full bg-success-soft px-2.5 py-1 text-xs font-semibold text-success"><Check className="size-3.5" /> Picked up at {timeOnly(student.pickup.releasedAt!)}</span> : <span className="rounded-full bg-warning-soft px-2.5 py-1 text-xs font-semibold text-warning">Waiting for pickup</span>}
                            {student.pickup.pickedUpByName && <p className="mt-1 text-xs text-foreground-muted">Collected by {student.pickup.pickedUpByName}</p>}
                          </td>
                          <td className="px-5 py-3.5 text-right">
                            {student.pickup.pickedUp ? (
                              viewOfStudent(student) ? (
                                <Button size="sm" variant="outline" onClick={() => setPreview(viewOfStudent(student))}><Eye className="size-4" aria-hidden /> Preview</Button>
                              ) : (
                                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-success"><Check className="size-4" /> Picked up</span>
                              )
                            ) : canRecordPickup ? (
                              <Button size="sm" variant="accent" disabled={!student.place} onClick={() => setPicking({ student })}><UserCheck className="size-4" /> Release</Button>
                            ) : <span className="text-xs text-foreground-muted">Waiting</span>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <Pager page={studentPage.page} totalPages={studentPage.totalPages} onPage={(value) => filters.update("page", String(value))} />
              </>
            )}
          </Card>
        ) : (
          <Card>
            <Filters {...filterProps} date={filters.date} onDate={(value) => filters.update("date", value, true)} showClassFilters={canUseQueue} />
            {busy ? (
              <CardContent className="space-y-3 pt-5"><Skeleton className="h-14" /><Skeleton className="h-14" /><Skeleton className="h-14" /></CardContent>
            ) : failed ? (
              <CardContent className="py-12 text-center text-sm text-danger">{getApiError(failed)?.message ?? "Could not load the pickup register."}</CardContent>
            ) : !register?.items.length ? (
              <CardContent className="py-12 text-center"><p className="font-semibold">No pickups recorded for this date</p><p className="mt-1 text-sm text-foreground-muted">Choose another date or clear the filters.</p></CardContent>
            ) : (
              <>
                <div className="relative overflow-x-auto">
                  <table className="w-full min-w-[900px] text-left">
                    <thead className="bg-background text-xs font-semibold text-foreground-muted"><tr><th className="px-5 py-3">Student</th><th className="px-5 py-3">Class</th><th className="px-5 py-3">Collected by</th><th className="px-5 py-3">Released / recorded by</th><th className="px-5 py-3 text-right">Photo</th></tr></thead>
                    <tbody>{register.items.map((row) => <PickupRegisterRow key={row.id} row={row} onPreview={setPreview} />)}</tbody>
                  </table>
                </div>
                <Pager page={register.page} totalPages={register.totalPages} onPage={(value) => filters.update("page", String(value))} />
              </>
            )}
          </Card>
        )}
      </TabPanel>

      {picking && <PickupDialog key={picking.student?.id ?? "find"} student={picking.student} onClose={() => setPicking(null)} />}
      {preview && <PickupPreview pickup={preview} onClose={() => setPreview(null)} />}
    </div>
  );
}
