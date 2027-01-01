import { Fragment } from "react";
import { useSearchParams } from "react-router";
import { DateSheet, sheetTable } from "../../components/exams/DateSheet";
import { MyPapers } from "../../components/exams/MyPapers";
import { OtherDays } from "../../components/exams/OtherDays";
import { PaperChaptersList } from "../../components/exams/PaperChaptersList";
import { StudentFormHeader } from "../../components/students/StudentFormHeader";
import { Badge } from "../../components/ui/Badge";
import { Card } from "../../components/ui/Card";
import { ChipPicker } from "../../components/ui/ChipPicker";
import { Field } from "../../components/ui/Field";
import { PageTabs } from "../../components/ui/PageTabs";
import { Select } from "../../components/ui/Select";
import { Skeleton } from "../../components/ui/Skeleton";
import { useGetTeacherExamsQuery } from "../../redux/api/examsApi";
import type { TeacherExam, TeacherExamPaper } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { clock12, comeBy, commonTime, examDays, sheetDate, sheetDay, sheetNotes, sheetRows } from "../../utils/exams";
import { outOfText } from "../../utils/paperParts";
import { sittingsOf } from "../../utils/sittings";
import { cn } from "../../utils/helpers";
import { todayInIndia } from "../../utils/students";

type Tab = "timetable" | "mine" | "class" | "rooms";

const ALL = "all";

/**
 * Exams (`/my-exams`, 2026-12-03, user: "teacher, class teacher, mother teacher, helper sab login par exam ka tab, jisse har teacher time table dekh
 * paye; aur ek tab room ka"): every teacher's. The exam is chosen at the top (the one that is on, else the next) and kept in the address. 2026-12-04
 * ("class teacher ko ek aur tab; sab time table view mein"; "school ka time table poora, aur jo subject wo padhata hai uss class ka highlight"):
 * **Time table** is the date sheet class by class (2026-12-10, user: "upar saare class, jis par click karun uska time table"; All classes is the
 * whole exam in one) with the subjects they teach highlighted, **My class exams** (a class they hold) every paper of
 * that class, **Rooms** which roll numbers sit where and who is on duty. 2026-12-09: **My papers** the teacher's own papers (date, time, room) with
 * the chapters they write (components/exams/MyPapers.tsx), which show in the time tables. Marks are written on the Result page.
 */
export default function MyExamsPage() {
  const [params, setParams] = useSearchParams();
  const asked = params.get("exam") ?? undefined;
  const res = useGetTeacherExamsQuery(asked, { refetchOnMountOrArgChange: true });
  const items = res.data?.data.items ?? [];
  const exam = res.currentData?.data.exam;
  const held = exam?.myClasses ?? [];
  const asks = params.get("tab");
  const mine = exam?.myPapers ?? [];
  const tab: Tab = asks === "rooms" ? "rooms" : asks === "class" && held.length > 0 ? "class" : asks === "mine" && mine.length > 0 ? "mine" : "timetable";

  const keep = (key: string, value: string | null) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value === null) next.delete(key);
        else next.set(key, value);
        return next;
      },
      { replace: true }
    );

  return (
    <div className="space-y-6">
      <StudentFormHeader title="Exams" crumbs={[{ label: "Dashboard", to: "/dashboard" }]} />
      {res.isLoading ? (
        <Skeleton className="h-64 rounded-2xl" />
      ) : res.error && !res.currentData ? (
        <Card className="px-5 py-10 text-center text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the exams."}</Card>
      ) : items.length === 0 ? (
        <Card className="px-5 py-14 text-center text-sm font-semibold text-foreground-muted">The school has not scheduled an exam yet</Card>
      ) : (
        <>
          <Field id="my-exam" label="Exam" quiet className="max-w-md">
            <Select id="my-exam" value={asked ?? exam?.id ?? items[0].id} onChange={(id) => keep("exam", id)} options={items.map((e) => ({ value: e.id, label: `${e.name} · ${examDays(e.startDate, e.endDate)}` }))} />
          </Field>
          {!exam ? (
            <Skeleton className="h-64 rounded-2xl" />
          ) : (
            <>
              <PageTabs
                label="Exam views"
                tabs={[{ id: "timetable", label: "Time table" }, ...(mine.length > 0 ? [{ id: "mine", label: "My papers" }] : []), ...(held.length > 0 ? [{ id: "class", label: "My class exams" }] : []), { id: "rooms", label: "Rooms" }]}
                value={tab}
                onChange={(id) => keep("tab", id === "timetable" ? null : id)}
              />
              {tab === "rooms" ? (
                <Rooms exam={exam} />
              ) : tab === "mine" ? (
                <MyPapers papers={mine} />
              ) : tab === "class" ? (
                <div className="space-y-6">
                  {held.map((c) => (
                    <ExamSheet key={c.id} exam={exam} forText={c.name} classId={c.id} papers={c.papers} empty={`No paper has been set for ${c.name} yet`} />
                  ))}
                </div>
              ) : (
                <TimeTable exam={exam} asked={params.get("class")} onPick={(id) => keep("class", id)} />
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}

/** A button for each class with a paper (the first open) and the class's own date sheet under it; All classes is the whole school's sheet. */
function TimeTable({ exam, asked, onPick }: { exam: TeacherExam; asked: string | null; onPick: (id: string) => void }) {
  const classes = [...new Map(exam.papers.flatMap((p) => p.classes).map((c) => [c.id, c])).values()].sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
  const picked = classes.length < 2 || asked === ALL ? undefined : (classes.find((c) => c.id === asked) ?? classes[0]);
  const ofClass = (id: string) =>
    exam.papers.flatMap((p) => {
      const own = p.classes.filter((c) => c.id === id);
      return own.length > 0 ? [{ ...p, classes: own, classIds: [id], myClassIds: p.myClassIds.filter((mine) => mine === id) }] : [];
    });

  return (
    <div className="space-y-4">
      {classes.length > 1 && <ChipPicker label="Class" value={picked?.id ?? ALL} options={[...classes.map((c) => ({ value: c.id, label: c.name })), { value: ALL, label: "All classes" }]} onChange={onPick} />}
      {picked ? (
        <ExamSheet key={picked.id} exam={exam} forText={picked.name} classId={picked.id} papers={ofClass(picked.id)} empty={`No paper has been set for ${picked.name} yet`} />
      ) : (
        <ExamSheet exam={exam} forText="All classes" papers={exam.papers} withClass empty="No paper has been set yet" />
      )}
    </div>
  );
}

/** The classes of a row, the ones where the teacher teaches the subject marked; a long list that is every class of the exam says so. */
function ClassNames({ exam, paper }: { exam: TeacherExam; paper: TeacherExamPaper }) {
  const everyClass = exam.audience?.classes.length ?? 0;
  const all = everyClass > 6 && paper.classes.length === everyClass;
  const shown = all ? paper.classes.filter((c) => paper.myClassIds.includes(c.id)) : paper.classes;
  const names = shown.map((c, i) => (
    <Fragment key={c.id}>
      {i > 0 && ", "}
      {paper.myClassIds.includes(c.id) ? <mark className="rounded bg-warning-line px-1 font-bold text-foreground">{c.name}</mark> : c.name}
    </Fragment>
  ));
  if (!all) return names;
  return (
    <>
      All classes
      {names.length > 0 && <span className="mt-0.5 block">{names}</span>}
    </>
  );
}

/** The papers as a date sheet, the earliest first: what the teacher teaches highlighted, the time on top when all share it. */
function ExamSheet({ exam, forText, classId, papers, withClass = false, empty }: { exam: TeacherExam; forText: string; classId?: string; papers: TeacherExamPaper[]; withClass?: boolean; empty: string }) {
  if (papers.length === 0) return <Card className="px-5 py-12 text-center text-sm font-semibold text-foreground-muted">{empty}</Card>;
  const rows = sheetRows(papers);
  const time = commonTime(rows);
  const marks = rows.some((p) => p.maxMarks !== null || p.gradeOnly);
  const today = todayInIndia();

  return (
    <DateSheet title={`${exam.name} · ${examDays(exam.startDate, exam.endDate)}`} forText={forText} time={time} notes={sheetNotes(exam)}>
      <table aria-label={`Exams of ${forText}`} className={sheetTable}>
        <thead>
          <tr>
            <th scope="col" className="w-12">No.</th>
            {/* The width that is left over goes to the classes (or, for one class, to the subject). */}
            <th scope="col" className="w-36">Day</th>
            <th scope="col" className="w-32">Date</th>
            <th scope="col" className={withClass ? "w-52" : undefined}>Subject</th>
            {withClass && <th scope="col">Class</th>}
            {!time && <th scope="col" className="w-48">Time</th>}
            {marks && <th scope="col" className="w-20">Marks</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((p, i) => {
            const mine = p.myClassIds.length > 0;
            return (
              <tr key={p.id} data-mine={mine || undefined} className={cn(mine && "bg-warning-soft")}>
                <td>{i + 1}</td>
                <td className="whitespace-nowrap">
                  {sheetDay(p.date)}
                  {p.date === today && (
                    <span className="ml-2">
                      <Badge tone="primary">Today</Badge>
                    </span>
                  )}
                </td>
                <td className="whitespace-nowrap">{sheetDate(p.date)}</td>
                <td>
                  <span className="font-semibold">{p.subject.name}</span>
                  {mine && (
                    <span className="ml-2">
                      <Badge tone="warning">You teach</Badge>
                    </span>
                  )}
                  <OtherDays days={sittingsOf(p)} />
                  <PaperChaptersList paper={p} classIds={classId ? [classId] : undefined} />
                  {p.holiday && (
                    <span className="mt-1 block">
                      <Badge tone="warning">Holiday: {p.holiday}</Badge>
                    </span>
                  )}
                </td>
                {withClass && (
                  <td>
                    <ClassNames exam={exam} paper={p} />
                  </td>
                )}
                {!time && (
                  <td className="whitespace-nowrap">
                    {`${clock12(p.startTime)} to ${clock12(p.endTime)}`}
                    {p.reportTime && <span className="block text-xs font-semibold text-primary-deep">{comeBy(p.reportTime)}</span>}
                  </td>
                )}
                {marks && <td>{outOfText(p)}</td>}
              </tr>
            );
          })}
        </tbody>
      </table>
    </DateSheet>
  );
}

function Rooms({ exam }: { exam: TeacherExam }) {
  if (exam.rooms.length === 0) {
    return <Card className="px-5 py-12 text-center text-sm font-semibold text-foreground-muted">The school has not set the rooms of this exam yet</Card>;
  }
  return (
    <Card className="overflow-hidden">
      <div className="overflow-x-auto">
        <table aria-label="Rooms" className="w-full min-w-[40rem] text-left text-sm">
          <thead className="bg-surface-muted/50">
            <tr className="text-xs font-bold uppercase tracking-wide text-foreground-muted">
              <th scope="col" className="px-5 py-3">Room</th>
              <th scope="col" className="px-4 py-3">On duty</th>
              <th scope="col" className="px-4 py-3">Class and roll numbers</th>
              <th scope="col" className="px-4 py-3">Children</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {exam.rooms.map((room) => (
              <tr key={room.room} className={cn("align-top", room.mine && "bg-primary-soft/60")}>
                <th scope="row" className="px-5 py-3 text-left font-bold text-foreground">
                  <span className="mr-2">{room.room}</span>
                  {room.mine && <Badge tone="primary">Your duty</Badge>}
                </th>
                <td className="px-4 py-3 text-foreground">{room.teachers.length > 0 ? room.teachers.map((t) => t.name).join(", ") : <span className="text-foreground-muted">–</span>}</td>
                <td className="px-4 py-3 text-foreground">
                  {room.seats.map((s) => (
                    <p key={`${s.place}-${s.fromRoll}`}>{`${s.place} · ${s.fromRoll} to ${s.toRoll}`}</p>
                  ))}
                </td>
                <td className="px-4 py-3 font-semibold text-foreground">{room.students}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
