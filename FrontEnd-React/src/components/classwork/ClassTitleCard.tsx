import { Card } from "../ui/Card";

/** A class of the teacher's and who teaches it, on top of their class pages (My class, Time table); with what they teach there. */
export function ClassTitleCard({ label, classTeacher, helper, motherWay, subjects = [] }: { label: string; classTeacher: { name: string } | null; helper: { name: string } | null; motherWay: boolean; subjects?: string[] }) {
  return (
    <Card className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-4">
      <h2 className="text-section-heading">{label}</h2>
      <span className="flex flex-wrap items-center gap-2">
        {classTeacher && <span className="rounded-full bg-primary-soft px-3 py-1 text-sm font-bold text-primary-deep">{`${motherWay ? "Mother teacher" : "Class teacher"}: ${classTeacher.name}`}</span>}
        {helper && <span className="rounded-full bg-info-soft px-3 py-1 text-sm font-bold text-info">{`Helper teacher: ${helper.name}`}</span>}
      </span>
      {subjects.length > 0 && <span className="text-sm text-foreground-muted">{`You teach: ${subjects.join(", ")}`}</span>}
    </Card>
  );
}
