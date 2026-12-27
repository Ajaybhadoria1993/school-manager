import { FeatureGate } from "../../features/FeatureGate";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useSearchParams } from "react-router";
import { Camera, Check, ChevronLeft, ChevronRight, Eye, Search, UserCheck, X } from "lucide-react";
import type { PickupStudent, StudentPickupRecord } from "../../types";
import { useGetPickupClassesQuery, useGetPickupPhotoMutation, useGetPickupRegisterQuery, useGetPickupStudentsQuery, useReleaseStudentMutation } from "../../redux/api/studentPickupApi";
import { getApiError } from "../../utils/apiErrors";
import { formatDateTime } from "../../utils/status";
import { shrinkPhoto, MAX_PHOTO_BYTES } from "../../utils/image";
import { todayInIndia } from "../../utils/students";
import { useToast } from "../../components/ui/toast-context";
import { useAuth } from "../../hooks/useAuth";
import { canStudentPickup } from "../../utils/permissions";
import { AppModal, CancelButton, ModalError } from "../../components/ui/AppModal";
import { Button } from "../../components/ui/Button";
import { Card, CardContent } from "../../components/ui/Card";
import { Field } from "../../components/ui/Field";
import { Input, Textarea } from "../../components/ui/Input";
import { PageHeader } from "../../components/ui/PageHeader";
import { PageTabs, type PageTab } from "../../components/ui/PageTabs";
import { Select } from "../../components/ui/Select";
import { Skeleton } from "../../components/ui/Skeleton";
import { TabPanel } from "../../components/ui/TabPanel";
import { sectionedName } from "../../utils/academics";

const PAGE_SIZE = 25;
type Tab = "students" | "register";

const PICKUP_RELATIONS = [
  { value: "Mother", label: "Mother" },
  { value: "Father", label: "Father" },
  { value: "Grandmother", label: "Grandmother" },
  { value: "Grandfather", label: "Grandfather" },
  { value: "Brother", label: "Brother" },
  { value: "Sister", label: "Sister" },
  { value: "Aunt", label: "Aunt" },
  { value: "Uncle", label: "Uncle" },
  { value: "Legal guardian", label: "Legal guardian" },
  { value: "Family driver", label: "Family driver" },
  { value: "other", label: "Other relation" },
] as const;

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
  const classOptions = classes.map(({ id, name }) => ({ value: id, label: name }));
  const sectionOptions = (pickedClass?.sections ?? []).map(({ id, name }) => ({ value: id, label: name }));
  const hasFilter = !!(q || classId || sectionId);
  return (
    <div className={`grid gap-3 border-b border-border p-4 sm:items-end ${showClassFilters ? (date ? "sm:grid-cols-[190px_minmax(220px,1fr)_minmax(160px,220px)_minmax(140px,180px)_auto]" : "sm:grid-cols-[minmax(220px,1fr)_minmax(160px,220px)_minmax(140px,180px)_auto]") : (date ? "sm:grid-cols-[190px_minmax(220px,1fr)_auto]" : "sm:grid-cols-[minmax(220px,1fr)_auto]")}`}>
      {date && <Field id="pickup-date" label="Register date"><Input id="pickup-date" type="date" value={date} onChange={(event) => onDate?.(event.target.value)} /></Field>}
      <Field id="pickup-search" label="Find a student" optional>
        <Input id="pickup-search" value={q} onChange={(event) => onSearch(event.target.value)} placeholder="Name or admission number" icon={Search} />
      </Field>
      {showClassFilters && <>
        <Field id="pickup-class" label="Class" optional>
          <Select id="pickup-class" value={classId} onChange={onClass} placeholder="All classes" options={classOptions} />
        </Field>
        {(pickedClass?.sections.length ?? 0) > 1 && (
          <Field id="pickup-section" label="Section" optional>
            <Select id="pickup-section" value={sectionId} onChange={onSection} placeholder="All sections" options={sectionOptions} />
          </Field>
        )}
      </>}
      {hasFilter && <Button variant="ghost" size="sm" className="mb-0.5" onClick={onClear}><X className="size-4" /> Clear</Button>}
    </div>
  );
}

function ReleaseDialog({ student, onClose, onSaved }: { student: PickupStudent; onClose: () => void; onSaved: () => void }) {
  const [release, { isLoading }] = useReleaseStudentMutation();
  const [pickedUpByName, setPickedUpByName] = useState("");
  const [relationChoice, setRelationChoice] = useState("");
  const [otherRelation, setOtherRelation] = useState("");
  const [relationProblem, setRelationProblem] = useState<string | null>(null);
  const [mobile, setMobile] = useState("");
  const [note, setNote] = useState("");
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [photoProblem, setPhotoProblem] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [preparingPhoto, setPreparingPhoto] = useState(false);
  const preview = useMemo(() => (photo ? URL.createObjectURL(photo) : null), [photo]);
  const { push } = useToast();

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  async function choosePhoto(file?: File) {
    setPhotoProblem(null);
    setPhoto(null);
    if (!file) return;
    setPreparingPhoto(true);
    try {
      const small = await shrinkPhoto(file);
      if (small.size > MAX_PHOTO_BYTES) {
        setPhotoProblem("Photo is too large. Choose a smaller picture.");
      } else {
        setPhoto(small);
      }
    } finally {
      setPreparingPhoto(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const relation = relationChoice === "other" ? otherRelation.trim() : relationChoice;
    if (!relation) {
      setRelationProblem(relationChoice === "other" ? "Enter the relation to the student." : "Choose the person's relation to the student.");
      return;
    }
    if (relation.length < 2) {
      setRelationProblem("Enter at least 2 characters.");
      return;
    }
    setRelationProblem(null);
    const body = new FormData();
    body.append("pickedUpByName", pickedUpByName.trim());
    body.append("relation", relation.trim());
    body.append("mobile", mobile.replace(/\D/g, ""));
    body.append("note", note.trim());
    if (photo) body.append("photo", photo, "pickup-photo.jpg");
    try {
      await release({ id: student.id, body }).unwrap();
      push("success", `${student.name} marked as picked up`);
      onSaved();
    } catch (err) {
      setError(getApiError(err)?.message ?? "Could not record this pickup. Please try again.");
    }
  }

  return (
    <AppModal
      title="Release student"
      icon={UserCheck}
      busy={isLoading}
      onClose={onClose}
      footer={
        <>
          <CancelButton onClose={onClose} disabled={isLoading} />
          <Button type="submit" form="pickup-release-form" loading={isLoading || preparingPhoto}><Check className="size-4" /> Confirm pickup</Button>
        </>
      }
    >
      <div className="rounded-xl bg-primary-soft/50 px-4 py-3">
        <p className="font-semibold text-foreground">{student.name}</p>
        <p className="mt-0.5 text-sm text-foreground-muted">{student.admissionNumber} · {placeLabel(student)}</p>
      </div>
      <form id="pickup-release-form" onSubmit={submit} className="space-y-4">
        <ModalError message={error} />
        <div>
          <p className="text-sm font-semibold text-foreground">Collector details</p>
          <p className="mt-0.5 text-xs text-foreground-muted">Record the person who is taking the student home.</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="pickup-person" label="Person's full name">
            <Input id="pickup-person" autoFocus required maxLength={80} value={pickedUpByName} onChange={(event) => setPickedUpByName(event.target.value)} placeholder="Enter full name" />
          </Field>
          <Field id="pickup-relation" label="Relation to student" error={relationChoice === "other" ? undefined : relationProblem ?? undefined}>
            <Select
              id="pickup-relation"
              value={relationChoice}
              onChange={(value) => {
                setRelationChoice(value);
                if (value !== "other") setOtherRelation("");
                setRelationProblem(null);
              }}
              placeholder="Select relation"
              options={PICKUP_RELATIONS}
              invalid={relationChoice !== "other" && !!relationProblem}
            />
          </Field>
        </div>
        {relationChoice === "other" && (
          <Field id="pickup-other-relation" label="Other relation" error={relationProblem ?? undefined} hint="For example: neighbour, cousin or family friend.">
            <Input id="pickup-other-relation" autoFocus required maxLength={40} value={otherRelation} onChange={(event) => { setOtherRelation(event.target.value); setRelationProblem(null); }} placeholder="Enter relation" />
          </Field>
        )}
        <Field id="pickup-mobile" label="Mobile number" optional>
          <Input id="pickup-mobile" type="tel" inputMode="numeric" prefix="+91" maxLength={10} value={mobile} onChange={(event) => setMobile(event.target.value.replace(/\D/g, "").slice(0, 10))} placeholder="10-digit number" />
        </Field>
        <Field id="pickup-note" label="Note for the school" optional hint="Use this only if there is something useful to record.">
          <Textarea id="pickup-note" rows={2} maxLength={200} value={note} onChange={(event) => setNote(event.target.value)} placeholder="Add a short note" />
        </Field>
        <Field id="pickup-photo" label="Photo of the person collecting" optional hint="Use the camera on a phone, or choose a picture. The image is kept with this register entry.">
          <FeatureGate feature="photoUpload" className="block">
          <input
            id="pickup-photo"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            capture="environment"
            onChange={(event) => void choosePhoto(event.currentTarget.files?.[0])}
            className="block w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm file:mr-3 file:rounded-md file:border-0 file:bg-primary-soft file:px-3 file:py-1.5 file:font-semibold file:text-primary"
          />
          </FeatureGate>
          {preparingPhoto && <p className="mt-1 text-xs text-foreground-muted">Preparing photo…</p>}
          {photoProblem && <p className="mt-1 text-xs font-medium text-danger">{photoProblem}</p>}
          {preview && <img src={preview} alt="Selected person collecting the student" className="mt-3 size-24 rounded-xl object-cover" />}
        </Field>
      </form>
    </AppModal>
  );
}

function PickupRegisterRow({ row, onPhoto }: { row: StudentPickupRecord; onPhoto: (record: StudentPickupRecord) => void }) {
  return (
    <tr className="border-t border-border/70 align-top">
      <td className="px-5 py-3.5">
        <p className="font-semibold text-foreground">{row.studentName}</p>
        <p className="mt-0.5 text-xs text-foreground-muted">{row.admissionNumber} · {row.academicYearName}</p>
      </td>
      <td className="px-5 py-3.5 text-sm text-foreground-muted">{sectionedName(row.className, row.sectionName, row.sectionCount)}{row.rollNumber ? ` · Roll ${row.rollNumber}` : ""}</td>
      <td className="px-5 py-3.5">
        <p className="font-medium text-foreground">{row.pickedUpByName}</p>
        <p className="mt-0.5 text-xs text-foreground-muted">{row.relation}{row.mobile ? ` · ${row.mobile}` : ""}</p>
        {row.note && <p className="mt-1 max-w-xs text-xs text-foreground-muted">{row.note}</p>}
      </td>
      <td className="px-5 py-3.5 text-sm text-foreground-muted"><p>{formatDateTime(row.releasedAt)}</p><p className="mt-0.5 text-xs">Recorded by {row.releasedByName}</p></td>
      <td className="px-5 py-3.5 text-right">
        {row.hasPhoto ? <Button variant="outline" size="sm" onClick={() => onPhoto(row)}><Eye className="size-4" /> View photo</Button> : <span className="text-xs text-foreground-muted">No photo</span>}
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
  const [selected, setSelected] = useState<PickupStudent | null>(null);
  const [photoView, setPhotoView] = useState<{ url: string; name: string } | null>(null);
  const [loadPhoto, photoState] = useGetPickupPhotoMutation();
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
  const { push } = useToast();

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
  useEffect(() => () => { if (photoView?.url) URL.revokeObjectURL(photoView.url); }, [photoView]);

  const tabs: PageTab<Tab>[] = [
    ...(canUseQueue ? [{ id: "students" as const, label: "Student list", count: studentPage?.total ?? 0 }] : []),
    ...(canSeeRegister ? [{ id: "register" as const, label: "Pickup register", count: register?.total ?? 0 }] : []),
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

  async function showPhoto(record: StudentPickupRecord) {
    try {
      const url = await loadPhoto(record.id).unwrap();
      setPhotoView({ url, name: record.studentName });
    } catch (err) {
      push("error", getApiError(err)?.message ?? "Could not open the pickup photo.");
    }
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
                          <td className="px-5 py-3.5"><p className="font-semibold text-foreground">{student.name}</p><p className="mt-0.5 text-xs text-foreground-muted">{student.admissionNumber}</p></td>
                          <td className="px-5 py-3.5 text-sm text-foreground-muted">{placeLabel(student)}</td>
                          <td className="px-5 py-3.5">
                            {student.pickup.pickedUp ? <span className="inline-flex items-center gap-1.5 rounded-full bg-success-soft px-2.5 py-1 text-xs font-semibold text-success"><Check className="size-3.5" /> Picked up at {timeOnly(student.pickup.releasedAt!)}</span> : <span className="rounded-full bg-warning-soft px-2.5 py-1 text-xs font-semibold text-warning">Waiting for pickup</span>}
                            {student.pickup.pickedUpByName && <p className="mt-1 text-xs text-foreground-muted">Collected by {student.pickup.pickedUpByName}</p>}
                          </td>
                          <td className="px-5 py-3.5 text-right">
                            {student.pickup.pickedUp ? (
                              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-success"><Check className="size-4" /> Picked up</span>
                            ) : canRecordPickup ? (
                              <Button size="sm" variant="accent" disabled={!student.place} onClick={() => setSelected(student)}><UserCheck className="size-4" /> Release</Button>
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
                    <tbody>{register.items.map((row) => <PickupRegisterRow key={row.id} row={row} onPhoto={(item) => void showPhoto(item)} />)}</tbody>
                  </table>
                </div>
                <Pager page={register.page} totalPages={register.totalPages} onPage={(value) => filters.update("page", String(value))} />
              </>
            )}
          </Card>
        )}
      </TabPanel>

      {selected && <ReleaseDialog key={selected.id} student={selected} onClose={() => setSelected(null)} onSaved={() => setSelected(null)} />}
      {photoView && (
        <AppModal title={`Pickup photo · ${photoView.name}`} icon={Camera} onClose={() => setPhotoView(null)}>
          <img src={photoView.url} alt={`Photo of the person who collected ${photoView.name}`} className="mx-auto max-h-[65vh] max-w-full rounded-xl object-contain" />
        </AppModal>
      )}
      {photoState.isLoading && <span className="sr-only" role="status">Loading pickup photo</span>}
    </div>
  );
}
