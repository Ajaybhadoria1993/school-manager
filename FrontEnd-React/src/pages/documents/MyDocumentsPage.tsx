import { DocumentList } from "../../components/documents/DocumentList";
import { ResumeField } from "../../components/profile/ResumeField";
import { StudentFormHeader } from "../../components/students/StudentFormHeader";
import { Card } from "../../components/ui/Card";
import { useAuth } from "../../hooks/useAuth";
import { useGetDocumentsQuery } from "../../redux/api/profileApi";

/**
 * My documents (`/my-documents`): the joining documents of the signed-in teacher or staff member. What the school has is ticked; they upload
 * the rest, and the school sees them on their page (docs/profiles.md). Removing a file is the school's.
 */
export default function MyDocumentsPage() {
  const { user } = useAuth();
  // The same read as the list's. Someone who teaches has the teaching certificates on theirs, and a resume.
  const res = useGetDocumentsQuery("/profile/documents");
  const teaches = !!res.data?.data.documents.some((d) => d.key === "bed");

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6">
      <StudentFormHeader title="My documents" crumbs={[{ label: "Dashboard", to: "/dashboard" }]} />
      <Card className="p-5">
        <DocumentList base="/profile/documents" personName={user?.name ?? "you"} mayChange mayRemove={false} mayOpenFiles />
      </Card>
      {teaches && (
        <Card className="p-5" role="region" aria-label="Resume">
          <ResumeField canChange />
        </Card>
      )}
    </div>
  );
}
