import { AcademicYearService } from "../../academics/services/academicYear.service";
import { myClassesOf } from "../../classroom/services/myClass.service";
import { todayInIndia } from "../../students/schemas/students.schemas";
import { Subject } from "../../subjects/models/Subject";
import { minutesToClock } from "../../timetable/time";
import { Exam } from "../models/Exam";
import { ExamPaper } from "../models/ExamPaper";
import { asId, fromDay } from "./dto";
import { LIVE } from "./live";
import { withPapersGiven } from "./markers";
import { sittingsOf } from "./paperParts";

/** An oral or a practical a teacher takes today: a tap opens that class's marks. */
export interface SittingTodayDto {
  paperId: string;
  classId: string;
  sectionId: string | null;
  label: string;
  exam: { id: string; name: string };
  subject: { id: string; name: string };
  /** "Oral", "Practical": the line of the paper held today. */
  part: string;
  startTime: string;
  endTime: string;
}

/**
 * The orals and practicals of today the signed-in teacher takes (2027-01-01, the owner: "Teacher app ke Home par Oral today"): the lines of a paper held
 * apart from it, on a day or at a time of their own, in the subjects they teach (or a paper given to them), one for each class (section), by time.
 */
export async function sittingsToday(tenantId: string, userId: string): Promise<{ date: string; items: SittingTodayDto[] }> {
  const date = todayInIndia();
  const school = asId(tenantId);
  const yearId = await AcademicYearService.activeYearId(tenantId);
  const day = fromDay(date);
  const papers = yearId ? await ExamPaper.find({ ...LIVE, tenantId: school, academicYearId: yearId, $or: [{ "parts.date": day }, { date: day, "parts.0": { $exists: true } }] }).lean() : [];
  const held = papers.flatMap((paper) => sittingsOf(paper).filter((s) => s.date === date).map((s) => ({ paper, ...s })));
  // Most days have none: nothing more is read then.
  if (held.length === 0) return { date, items: [] };
  const [exams, subjects, mine] = await Promise.all([
    Exam.find({ ...LIVE, tenantId: school, _id: { $in: papers.map((p) => p.examId) } }).select("name").lean(),
    Subject.find({ tenantId: school, _id: { $in: papers.map((p) => p.subjectId) } }).select("name").lean(),
    myClassesOf(tenantId, userId).then((m) => withPapersGiven(tenantId, m)),
  ]);
  const examOf = new Map(exams.map((e) => [e._id.toString(), e.name]));
  const subjectOf = new Map(subjects.map((s) => [s._id.toString(), s.name]));
  const items = held
    .sort((a, b) => a.start - b.start)
    .flatMap(({ paper, name, start, duration }) => {
      const exam = examOf.get(paper.examId.toString());
      const subject = subjectOf.get(paper.subjectId.toString());
      if (!exam || !subject) return [];
      return (mine?.classes ?? [])
        .filter((c) => c.subjects.includes(subject) && paper.classIds.some((id) => id.toString() === c.classId))
        .map((c): SittingTodayDto => ({
          paperId: paper._id.toString(),
          classId: c.classId,
          sectionId: c.sectionId,
          label: c.label,
          exam: { id: paper.examId.toString(), name: exam },
          subject: { id: paper.subjectId.toString(), name: subject },
          part: name,
          startTime: minutesToClock(start),
          endTime: minutesToClock(start + duration),
        }));
    });
  return { date, items };
}
