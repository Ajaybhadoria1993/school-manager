import { useState } from "react";
import { useGetClassMarksheetsQuery } from "../../redux/api/examsApi";
import { getApiError } from "../../utils/apiErrors";
import { matchesStudent } from "../../utils/exams";
import { DocumentDialog } from "../documents/DocumentDialog";
import { MarksheetSheet } from "../marksheet/MarksheetSheet";
import { Skeleton } from "../ui/Skeleton";
import { StudentSearch } from "./StudentSearch";

/**
 * Every child of a class on the school's marksheet, with the marks in so far (2026-12-20, the phone app shows the same). Read only when the
 * window is opened; printed one child to a page, the ones searched for only. An exam with no room on the sheet is said above it, so no mark goes missing unnoticed.
 */
export function ClassMarksheetsDialog({ classId, sectionId, label, onClose }: { classId: string; sectionId: string | null; label: string; onClose: () => void }) {
  const res = useGetClassMarksheetsQuery({ classId, sectionId }, { refetchOnMountOrArgChange: true });
  const data = res.currentData?.data;
  const left = data?.unplaced ?? [];
  const [search, setSearch] = useState("");
  const shown = data?.students.filter((child) => matchesStudent(child, search)) ?? [];

  return (
    <DocumentDialog
      title={`Marksheets · ${label}`}
      onClose={onClose}
      ready={shown.length > 0}
      extra={
        <>
          {left.length > 0 && (
            <p role="alert" className="mb-3 rounded-xl border border-danger/40 px-4 py-2 text-sm font-semibold text-danger">
              {`Not on these sheets, which hold 12 exams: ${left.join(", ")}.`}
            </p>
          )}
          {data && data.students.length > 0 && (
            <div className="mb-4">
              <StudentSearch id="marksheet-student" value={search} onChange={setSearch} className="w-full sm:w-72" />
              {shown.length === 0 && <p className="mt-4 text-sm text-foreground-muted">No student here.</p>}
            </div>
          )}
        </>
      }
    >
      {data ? (
        <>
          {/* The paper is the whole page: no margin of the printer's around it. */}
          <style>{"@media print { @page { size: A4; margin: 0; } }"}</style>
          {shown.map((child) => (
            <div key={child.id} className="print-page mx-auto w-fit print:w-auto">
              <MarksheetSheet school={data.school} letterhead={data.letterhead} template={data.template} boardLogo={data.boardLogo} child={child} />
            </div>
          ))}
        </>
      ) : res.error && !res.isFetching ? (
        <p className="px-5 py-8 text-center text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the marksheets."}</p>
      ) : (
        <Skeleton className="h-64 rounded-2xl" />
      )}
    </DocumentDialog>
  );
}
