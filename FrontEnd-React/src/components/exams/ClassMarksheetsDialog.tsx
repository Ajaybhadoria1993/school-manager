import { useGetClassMarksheetsQuery } from "../../redux/api/examsApi";
import { getApiError } from "../../utils/apiErrors";
import { DocumentDialog } from "../documents/DocumentDialog";
import { MarksheetSheet } from "../marksheet/MarksheetSheet";
import { Skeleton } from "../ui/Skeleton";

/**
 * Every child of a class on the school's marksheet template, with the marks in so far (2026-12-20, the phone app shows the same). Read only when the
 * window is opened; printed one child to a page. What has no place on the sheet is said above it, so no mark goes missing unnoticed.
 */
export function ClassMarksheetsDialog({ classId, sectionId, label, onClose }: { classId: string; sectionId: string | null; label: string; onClose: () => void }) {
  const res = useGetClassMarksheetsQuery({ classId, sectionId }, { refetchOnMountOrArgChange: true });
  const data = res.currentData?.data;
  const left = data
    ? [
        data.missing.length > 0 && `No line on the template for ${data.missing.join(", ")}.`,
        data.unplaced && data.unplaced.length > 0 && `No column on the template for ${data.unplaced.join(", ")}.`,
      ].filter(Boolean)
    : [];

  return (
    <DocumentDialog
      title={`Marksheets · ${label}`}
      onClose={onClose}
      ready={!!data && data.students.length > 0}
      extra={
        left.length > 0 && (
          <p role="alert" className="mb-3 rounded-xl border border-danger/40 px-4 py-2 text-sm font-semibold text-danger">
            {`Marks left off these sheets: ${left.join(" ")} Add them in Settings > Marksheet template.`}
          </p>
        )
      }
    >
      {data ? (
        <>
          {/* The paper is the whole page: no margin of the printer's around it. */}
          <style>{"@media print { @page { size: A4; margin: 0; } }"}</style>
          {data.students.map((child) => (
            <div key={child.id} className="print-page">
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
