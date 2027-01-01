import { useState } from "react";
import { skipToken } from "@reduxjs/toolkit/query";
import { UserMinus, UserRoundCheck } from "lucide-react";
import { useGetGridQuery, useGetOverviewQuery, useSetClassTeacherMutation } from "../../redux/api/timetableApi";
import type { Teacher, TeacherUnit } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { cn } from "../../utils/helpers";
import { unitOf, unitValue } from "../../utils/teacherPeriods";
import { AppModal, CancelButton, ModalError } from "../ui/AppModal";
import { Button } from "../ui/Button";
import { Select } from "../ui/Select";
import { useToast } from "../ui/toast-context";

/**
 * The teacher made the class teacher of a class from their own page (2026-12-26, the owner: "yahin se class teacher assign kar paun; agar dusri
 * class mein assign karun aur wahan koi already ho to checkbox mein replace karne ka pucho, fir ho jaaye"). The class is chosen; one that has a
 * class teacher says who, in red, with the tick that replaces them. A teacher who is the class teacher of another class leaves it (said in amber).
 * Save is never switched off: without the tick it says what is missing. The class they have now is on top with **Remove** (2027-01-01, the owner:
 * "pehle se hai to show kar, hata sakun aur add kar paun"), which the page asks about first.
 */
export function MakeClassTeacherDialog({ teacher, posts, mayChoose = true, onRemove, onClose }: { teacher: Teacher; posts: TeacherUnit[]; /** May give them a class (the timetable permission); without it a class is only taken away. */ mayChoose?: boolean; onRemove: (unit: TeacherUnit) => void; onClose: () => void }) {
  const [unit, setUnit] = useState("");
  const [replace, setReplace] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [shake, setShake] = useState(0);
  const [setClassTeacher, { isLoading }] = useSetClassTeacherMutation();
  const { push } = useToast();
  const units = useGetOverviewQuery(mayChoose ? { status: "all" } : skipToken).data?.data.units ?? [];
  const grid = useGetGridQuery(unit ? unitOf(unit) : skipToken);
  const label = units.find((u) => unitValue(u.classId, u.sectionId) === unit)?.label ?? "the class";
  const now = grid.data?.data.classTeacher ?? null;
  const theirs = now?.id === teacher.id;
  const others = posts.map((p) => p.label).filter((l) => l !== label);

  async function save() {
    setFailure(null);
    const missing = !unit ? "Choose the class" : !grid.data ? "Loading the class…" : theirs ? `${teacher.name} is the class teacher of ${label} already` : now && !replace ? `Tick "Replace ${now.name}" to make ${teacher.name} the class teacher` : null;
    if (missing) {
      setProblem(missing);
      setShake((n) => n + 1);
      return;
    }
    try {
      const res = await setClassTeacher({ ...unitOf(unit), teacherId: teacher.id, ...(others.length > 0 ? { releaseOthers: true } : {}) }).unwrap();
      const left = res.data.released ?? [];
      push("success", `${teacher.name} is the class teacher of ${label}${left.length > 0 ? `, and no longer of ${left.join(", ")}` : ""}`);
      onClose();
    } catch (err) {
      setFailure(getApiError(err)?.message ?? "Could not make the class teacher. Please try again.");
    }
  }

  return (
    <AppModal
      title={posts.length > 0 ? "Class teacher" : "Make class teacher"}
      icon={UserRoundCheck}
      busy={isLoading}
      onClose={onClose}
      footer={
        <>
              <CancelButton onClose={onClose} disabled={isLoading} />
              {mayChoose && (
                <Button onClick={save} loading={isLoading}>
                  Save
                </Button>
              )}
        </>
      }
    >
      {posts.length > 0 && (
        <ul aria-label="Class teacher of" className="space-y-2">
          {posts.map((p) => (
            <li key={`${p.academicYear.id}:${p.classId}:${p.sectionId ?? "-"}`} className="flex items-center justify-between gap-3 rounded-xl border border-primary/25 bg-primary-soft px-3 py-2">
              <span className="text-sm text-foreground">
                Class teacher of <strong>{p.label}</strong>
                {new Set(posts.map((x) => x.academicYear.id)).size > 1 && <span className="text-foreground-muted"> · {p.academicYear.name}</span>}
              </span>
              <Button variant="outline" size="sm" disabled={isLoading} aria-label={`Remove ${teacher.name} as class teacher of ${p.label}`} onClick={() => onRemove(p)}>
                <UserMinus className="size-4" aria-hidden />
                Remove
              </Button>
            </li>
          ))}
        </ul>
      )}
      {mayChoose && (
        <>
      <p className="text-sm text-foreground-muted">
        {posts.length > 0 ? (
          "Change to another class:"
        ) : (
          <>
            <strong className="text-foreground">{teacher.name}</strong> becomes the class teacher of:
          </>
        )}
      </p>
      <Select
        aria-label="Class"
        placeholder="Choose the class"
        options={units.map((u) => ({ value: unitValue(u.classId, u.sectionId), label: u.label }))}
        value={unit}
        onChange={(next) => {
          setUnit(next);
          setReplace(false);
          setProblem(null);
        }}
      />
        </>
      )}
      {unit && grid.data && now && !theirs && (
        <div className="space-y-1.5 rounded-lg border border-danger/30 bg-danger-soft/60 px-3 py-2">
          <p className="text-sm font-medium text-danger">
            {label} has {now.name} as class teacher.
          </p>
          <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-foreground">
            <input
              type="checkbox"
              className="size-4 accent-primary"
              checked={replace}
              onChange={(e) => {
                setReplace(e.target.checked);
                setProblem(null);
              }}
            />
            Replace {now.name} with {teacher.name}
          </label>
        </div>
      )}
      {unit && grid.data && theirs && <p className="text-sm text-foreground-muted">{teacher.name} is the class teacher of {label} already.</p>}
      {unit && grid.data && !theirs && others.length > 0 && (
        <p className="text-xs font-medium text-warning">
          {teacher.name} is the class teacher of {others.join(", ")} now, and will no longer be.
        </p>
      )}
      {problem && (
        <p key={shake} role="alert" className={cn("shake text-sm font-medium text-danger")}>
          {problem}
        </p>
      )}
      <ModalError message={failure} />
    </AppModal>
  );
}
