import { AcademicYearService } from "../../academics/services/academicYear.service";
import { myClassesOf } from "../../classroom/services/myClass.service";
import { withPapersGiven } from "./markers";
import { chapterSubjects } from "../../timetable/services/mainTeacher";
import { todayInIndia } from "../../students/schemas/students.schemas";
import { Exam } from "../models/Exam";
import { roomKeyOf } from "../models/ExamDuty";
import { ExamPaper } from "../models/ExamPaper";
import type { TeacherExamsQuery } from "../schemas/exams.schemas";
import { audienceOf, schoolLayout, type SchoolLayout } from "./audience";
import { EXAM_NOT_FOUND, asId, countPapers, describePapers, toExamDto, type ExamDto, type PaperDto } from "./dto";
import { dayOffNames } from "./holidays";
import { SeatingService } from "./seating.service";
import { ExamChaptersService, chaptersDto, type ChaptersDto } from "./chapters.service";
import { sortExams } from "./status";
import { LIVE } from "./live";

/**
 * The teacher's Exams page (2026-12-03, user: "teacher, class teacher, mother teacher, helper sab login par exam ka tab, jisse har teacher time table
 * dekh paye; aur room ka tab, jis room mein jisko assign kiya hai wo bhi teacher ko dikhe"): every teacher of the school reads the year's exams, one
 * exam's timetable and its rooms with who is on duty in each. No child's name and no marks are in it. 2026-12-04 ("class teacher ko apni class ke
 * saare exam alag tab mein"; "school ka time table poora, aur jo subject wo padhata hai uss class ka highlight"): the timetable is every paper, each
 * saying in which of its classes the teacher teaches that subject; a class they hold (class teacher, mother teacher, helper) also comes by itself
 * with all its papers.
 */

export interface TeacherExamRoomDto {
  room: string;
  /** The reader is on duty in it. */
  mine: boolean;
  teachers: { id: string; name: string }[];
  /** The runs of roll numbers that sit in it, by class. */
  seats: { place: string; fromRoll: number; toRoll: number; students: number }[];
  students: number;
}

export interface TeacherPaperDto extends PaperDto {
  /** The classes of the paper in which the reader teaches its subject: what their page highlights. */
  myClassIds: string[];
}

/**
 * One paper of a class where the teacher teaches its subject (2026-12-09, the owner: "ek aur tab jisme sirf uss teacher ka: tumhara English
 * ka exam iss class ka, itni date, itne baje se itne baje tak, aur room number agar diya hai"): what their My papers tab lists, with the
 * chapters they write for it.
 */
export interface MyPaperDto {
  paperId: string;
  classId: string;
  className: string;
  subject: { id: string; name: string };
  date: string;
  startTime: string;
  endTime: string;
  reportTime: string | null;
  holiday: string | null;
  /** The rooms the class sits in for this exam, when the school set them. */
  rooms: string[];
  chapters: ChaptersDto;
  /** The reader is the subject's main teacher in this class, or ticked to write the chapters (another teacher of the subject only reads). */
  canWriteChapters: boolean;
}

export interface TeacherExamDto extends ExamDto {
  /** Every paper of the exam. */
  papers: TeacherPaperDto[];
  /** The classes the teacher holds, in the school's order, each with every paper of it. */
  myClasses: { id: string; name: string; papers: TeacherPaperDto[] }[];
  rooms: TeacherExamRoomDto[];
  /** The papers of the classes where the teacher teaches the subject, one line per class, the earliest first. */
  myPapers: MyPaperDto[];
}

export class TeacherExamsService {
  static async get(tenantId: string, userId: string, query: TeacherExamsQuery): Promise<{ items: ExamDto[]; exam: TeacherExamDto | null }> {
    const school = asId(tenantId);
    const yearId = await AcademicYearService.activeYearId(tenantId);
    const [exams, papers, layout] = yearId
      ? await Promise.all([Exam.find({ ...LIVE, tenantId: school, academicYearId: yearId }).lean(), ExamPaper.find({ ...LIVE, tenantId: school, academicYearId: yearId }).lean(), schoolLayout(tenantId)])
      : [[], [], { classes: [], departments: [] } as SchoolLayout];
    const counts = countPapers(papers);
    const today = todayInIndia();
    const items = sortExams(exams.map((e) => toExamDto(e, counts.get(e._id.toString()), today, audienceOf(e, layout))));

    const open = query.examId ? items.find((e) => e.id === query.examId) : items[0];
    if (query.examId && !open) throw EXAM_NOT_FOUND();
    if (!open || !yearId) return { items, exam: null };

    const [described, seating, mine] = await Promise.all([
      describePapers(tenantId, papers.filter((p) => p.examId.toString() === open.id)),
      SeatingService.rooms(tenantId, open.id),
      myClassesOf(tenantId, userId).then((m) => withPapersGiven(tenantId, m)),
    ]);
    const me = mine?.teacher._id.toString() ?? null;
    const taught = new Map<string, Set<string>>();
    for (const c of mine?.classes ?? []) taught.set(c.classId, new Set([...(taught.get(c.classId) ?? []), ...c.subjects]));
    const held = new Set(mine?.classes.filter((c) => c.post).map((c) => c.classId) ?? []);
    const holidays = await dayOffNames(tenantId, described);

    const all: TeacherPaperDto[] = described.map((p, i) => ({
      ...p,
      holiday: holidays[i],
      myClassIds: p.classes.filter((c) => taught.get(c.id)?.has(p.subject.name)).map((c) => c.id),
    }));
    // A held class by itself: its papers, each cut down to that class.
    const ofClass = (classId: string): TeacherPaperDto[] =>
      all.flatMap((p) => {
        const classes = p.classes.filter((c) => c.id === classId);
        return classes.length > 0 ? [{ ...p, classes, classIds: [classId], myClassIds: p.myClassIds.filter((id) => id === classId) }] : [];
      });
    const chapters = await ExamChaptersService.of(tenantId, all.filter((p) => p.myClassIds.length > 0).map((p) => asId(p.id)));
    const writes = mine ? await chapterSubjects(tenantId, yearId, mine.teacher._id) : new Set<string>();
    const photos = await ExamChaptersService.filesOf(tenantId, chapters.values());
    const roomsOf = (classId: string) => [...new Set(seating.items.filter((r) => r.classId === classId).map((r) => r.room))];
    const myPapers: MyPaperDto[] = all.flatMap((p) =>
      p.classes
        .filter((c) => p.myClassIds.includes(c.id))
        .map((c) => ({
          paperId: p.id,
          classId: c.id,
          className: c.name,
          subject: p.subject,
          date: p.date,
          startTime: p.startTime,
          endTime: p.endTime,
          reportTime: p.reportTime,
          holiday: p.holiday,
          rooms: roomsOf(c.id),
          chapters: chaptersDto(chapters.get(ExamChaptersService.keyOf(p.id, c.id)), photos, userId),
          // Over: only read, so the page and the app offer no Change and no request.
          canWriteChapters: !p.closed && writes.has(`${c.id}:${p.subject.id}`),
        }))
    );
    const myClasses = layout.classes.filter((c) => held.has(c._id.toString())).map((c) => ({ id: c._id.toString(), name: c.name, papers: ofClass(c._id.toString()) }));

    return {
      items,
      exam: {
        ...open,
        papers: all,
        myClasses,
        rooms: TeacherExamsService.rooms(seating, me),
        myPapers,
      },
    };
  }

  /** The runs of the exam put together room by room (the school's room order), with who is on duty there. */
  private static rooms(seating: Awaited<ReturnType<typeof SeatingService.rooms>>, me: string | null): TeacherExamRoomDto[] {
    const rooms = new Map<string, TeacherExamRoomDto>();
    for (const run of seating.items) {
      const key = roomKeyOf(run.room);
      let entry = rooms.get(key);
      if (!entry) {
        const teachers = seating.duties.find((d) => roomKeyOf(d.room) === key)?.teachers ?? [];
        entry = { room: run.room, mine: teachers.some((t) => t.id === me), teachers, seats: [], students: 0 };
        rooms.set(key, entry);
      }
      entry.seats.push({ place: run.place, fromRoll: run.fromRoll, toRoll: run.toRoll, students: run.students });
      entry.students += run.students;
    }
    return [...rooms.values()];
  }
}
