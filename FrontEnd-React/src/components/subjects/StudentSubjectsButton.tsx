import { useState } from "react";
import { BookOpenCheck } from "lucide-react";
import { Button } from "../ui/Button";
import { StudentSubjectsDialog } from "./StudentSubjectsDialog";

/** Opens who takes which subject of one class (or section). Who may change it is the server's answer inside the window. */
export function StudentSubjectsButton({ classId, sectionId, label }: { classId: string; sectionId: string | null; label: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        <BookOpenCheck className="size-4" aria-hidden />
        Student subjects
      </Button>
      {open && <StudentSubjectsDialog classId={classId} sectionId={sectionId} label={label} onClose={() => setOpen(false)} />}
    </>
  );
}
