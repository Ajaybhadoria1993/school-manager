import { Link } from "react-router";
import { useCan } from "../../hooks/useCan";
import type { TeachingProgress } from "../../types";
import { Card } from "../ui/Card";

type ClassChoice = TeachingProgress["options"]["classes"][number];

/**
 * Teaching progress with nothing to show because no subject is assigned (to the class chosen, or to any class): it says so, and takes someone
 * who may assign them to the class's Timetable & teachers (or to the classes).
 */
export function NothingAssigned({ chosen }: { chosen: ClassChoice | undefined }) {
  const can = useCan();
  const to = chosen ? `/school-class/${chosen.classId}/timetable${chosen.sectionId ? `?section=${chosen.sectionId}` : ""}` : "/school-class";

  return (
    <Card className="flex flex-col items-center gap-4 px-5 py-10 text-center">
      <p className="text-sm text-foreground-muted">No subject is assigned to {chosen ? chosen.label : "any class"} yet</p>
      {can("timetable.edit") && (
        <Link to={to} className="inline-flex h-10 items-center rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground">
          Assign subjects
        </Link>
      )}
    </Card>
  );
}
