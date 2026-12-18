import { useState } from "react";
import { UserCheck, UserPlus } from "lucide-react";
import { Button as HeroButton } from "@heroui/react";
import { attendanceApi } from "../../redux/api/attendanceApi";
import { useGetAttendanceAccessQuery, useSaveAttendanceAccessMutation } from "../../redux/api/classroomApi";
import { useAppDispatch } from "../../redux/hooks";
import type { AttendanceGiven } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { shortDay } from "../../utils/calendar";
import { todayInIndia } from "../../utils/students";
import { AppModal, ModalError } from "../ui/AppModal";
import { Button } from "../ui/Button";
import { DateBox } from "../ui/DateBox";
import { Field } from "../ui/Field";
import { SearchSelect } from "../ui/SearchSelect";
import { useToast } from "../ui/toast-context";

interface Props {
  classId: string;
  sectionId: string | null;
  /** The day on screen. */
  date: string;
  /** Whom that day's attendance is with, when it was given. */
  given: AttendanceGiven | null;
  /** Whether this reader may give it (the server says so). */
  canChange: boolean;
}

/**
 * The attendance of a class handed to another teacher (2026-12-18): whom it is with, and the button that opens the window to choose a teacher
 * (the class teacher, or the school). The class teacher keeps taking it too.
 */
export function GiveAttendance({ classId, sectionId, date, given, canChange }: Props) {
  const [open, setOpen] = useState(false);
  if (!canChange && !given) return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {given && (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-success-soft px-3 py-1 text-xs font-bold text-success ring-1 ring-inset ring-success/30">
          <UserCheck className="size-3.5" aria-hidden />
          Attendance with {given.name}
          {given.until && ` till ${shortDay(given.until)}`}
        </span>
      )}
      {canChange && (
        <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
          {!given && <UserPlus className="size-4" aria-hidden />}
          {given ? "Change" : "Give to another teacher"}
        </Button>
      )}
      {open && <GiveWindow classId={classId} sectionId={sectionId} date={date} onClose={() => setOpen(false)} />}
    </div>
  );
}

/** The teacher, the first day and (for more than one day) the last; **Remove access** takes it back from the first day on. */
function GiveWindow({ classId, sectionId, date, onClose }: { classId: string; sectionId: string | null; date: string; onClose: () => void }) {
  const today = todayInIndia();
  const [from, setFrom] = useState(date < today ? today : date);
  // Null: not touched, so what the server says for that day is shown.
  const [chosen, setChosen] = useState<string | null>(null);
  const [till, setTill] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  const res = useGetAttendanceAccessQuery({ classId, sectionId, date: from || today });
  const [save, { isLoading: saving, error, reset }] = useSaveAttendanceAccessMutation();
  const dispatch = useAppDispatch();
  const { push } = useToast();
  const data = res.currentData?.data;
  const given = data?.given ?? null;
  const teacherId = chosen ?? given?.id ?? "";
  const last = till ?? given?.until ?? "";
  // The teacher who has it may be away by now, and so not among those offered: they are still named.
  const offered = data ? [...data.teachers, ...(given && !data.teachers.some((t) => t.id === given.id) ? [given] : [])] : [];
  const problems = {
    teacher: teacherId === "" ? "Choose the teacher" : undefined,
    from: from === "" ? "Choose the day" : undefined,
    till: last !== "" && last < from ? "The last day cannot be before the first day" : undefined,
  };
  const shown = (k: keyof typeof problems) => (tried ? problems[k] : undefined);

  async function send(remove: boolean) {
    reset();
    if (!remove) {
      setTried(true);
      if (problems.teacher || problems.from || problems.till) return;
    }
    try {
      await save({ classId, sectionId, date: from, ...(!remove && last && last !== from ? { toDate: last } : {}), teacherId: remove ? null : teacherId }).unwrap();
    } catch {
      return;
    }
    // The school's day page is another slice: read it again.
    dispatch(attendanceApi.util.invalidateTags(["StudentAttendance"]));
    push("success", remove ? "Access removed" : `${offered.find((t) => t.id === teacherId)?.name ?? "The teacher"} can take the attendance`);
    onClose();
  }

  return (
    <AppModal
      title={data ? `Give attendance · ${data.label}` : "Give attendance"}
      icon={UserPlus}
      busy={saving}
      onClose={onClose}
      footer={
        <>
          {given && (
            <HeroButton variant="secondary" className="mr-auto" onPress={() => void send(true)} isDisabled={saving}>
              Remove access
            </HeroButton>
          )}
          <HeroButton variant="secondary" onPress={onClose} isDisabled={saving}>
            Cancel
          </HeroButton>
          <HeroButton variant="primary" isPending={saving} isDisabled={!data} onPress={() => void send(false)}>
            Save
          </HeroButton>
        </>
      }
    >
      <Field id="give-teacher" label="Teacher" error={shown("teacher")}>
        <SearchSelect id="give-teacher" value={teacherId} onChange={setChosen} placeholder="Choose a teacher" options={offered.map((t) => ({ value: t.id, label: t.name }))} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="give-from" label="From" error={shown("from")}>
          <DateBox id="give-from" label="From" value={from} onChange={setFrom} min={today} clearable={false} leadingIcon={false} invalid={!!shown("from")} />
        </Field>
        <Field id="give-till" label="Till" optional error={shown("till")}>
          <DateBox id="give-till" label="Till" value={last} onChange={setTill} min={from || undefined} leadingIcon={false} invalid={!!shown("till")} />
        </Field>
      </div>
      <ModalError message={(error ?? res.error) ? (getApiError(error ?? res.error)?.message ?? "Please try again.") : null} />
    </AppModal>
  );
}
