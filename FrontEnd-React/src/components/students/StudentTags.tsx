import { STUDENT_MARKS } from "../../constants/studentMarks";
import { useGetStudentTagsQuery } from "../../redux/api/studentsApi";
import { cn } from "../../utils/helpers";

const TAG = "inline-flex h-5 shrink-0 items-center rounded-md border px-1.5 text-[10px] font-extrabold tracking-wide no-underline";

/**
 * RTE, BPL, HOSTELER and TUITION beside a student's name, on every screen that shows one (2027-01-01, the owner: their fees differ, so whoever
 * looks knows). Nothing for any other student. One short list of ids for the whole school is read once and shared by every name. Never on a
 * printed paper (report card, admit card, ID card, certificate) or anything a parent sees.
 */
export function StudentTags({ id, className }: { id: string; className?: string }) {
  // One word, so a name draws again only when its own tags change.
  const { on } = useGetStudentTagsQuery(undefined, {
    selectFromResult: ({ data }) => ({ on: STUDENT_MARKS.filter((m) => data?.data?.[m.id]?.includes(id)).map((m) => m.id).join(" ") }),
  });
  if (!on) return null;
  const mine = on.split(" ");
  return (
    <span className={cn("ml-1.5 inline-flex shrink-0 gap-1 align-middle", className)}>
      {STUDENT_MARKS.filter((m) => mine.includes(m.id)).map((m) => (
        <span key={m.id} title={m.title} className={cn(TAG, m.look)}>
          {m.tag}
        </span>
      ))}
    </span>
  );
}
