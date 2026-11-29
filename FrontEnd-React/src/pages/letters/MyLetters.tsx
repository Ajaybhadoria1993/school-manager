import { useState } from "react";
import { Download, FileText, MailOpen } from "lucide-react";
import { LetterDialog } from "../../components/letters/LetterDialog";
import { StudentFormHeader } from "../../components/students/StudentFormHeader";
import { StudentsNotice } from "../../components/students/StudentsNotice";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Skeleton } from "../../components/ui/Skeleton";
import { LETTER_NAMES } from "../../constants/letters";
import { useGetMyLettersQuery } from "../../redux/api/lettersApi";
import { formatDay } from "../../utils/academicYear";
import { getApiError } from "../../utils/apiErrors";

/** My letters (`/my-letters`): the letters the school made for the signed-in teacher or staff member, to read and download. */
export default function MyLettersPage() {
  const res = useGetMyLettersQuery(undefined, { refetchOnMountOrArgChange: true });
  const [openId, setOpenId] = useState<string | null>(null);
  const items = res.data?.data.items;

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6">
      <StudentFormHeader title="My letters" crumbs={[{ label: "Dashboard", to: "/dashboard" }]} />
      {res.isLoading ? (
        <Skeleton className="h-32 rounded-2xl" />
      ) : !items ? (
        <Card className="flex flex-col items-center gap-3 py-10 text-center">
          <p className="text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load your letters."}</p>
          <Button variant="outline" onClick={() => res.refetch()}>
            Try again
          </Button>
        </Card>
      ) : items.length === 0 ? (
        <StudentsNotice icon={MailOpen} tone="primary" title="No letters yet">
          <p>Letters your school makes for you appear here.</p>
        </StudentsNotice>
      ) : (
        <ul aria-label="Your letters" className="space-y-3">
          {items.map((l) => (
            <li key={l.id}>
              <Card className="flex flex-wrap items-center gap-3 p-4">
                <span aria-hidden className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
                  <FileText className="size-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <h2 className="font-bold text-foreground">{LETTER_NAMES[l.kind]}</h2>
                  <p className="text-xs text-foreground-muted">
                    {l.number} · {formatDay(l.issuedOn)}
                  </p>
                </div>
                <Button variant="outline" aria-label={`View and download ${LETTER_NAMES[l.kind]} ${l.number}`} onClick={() => setOpenId(l.id)}>
                  <Download className="size-4" aria-hidden />
                  View and download
                </Button>
              </Card>
            </li>
          ))}
        </ul>
      )}
      {openId && <LetterDialog id={openId} mine onClose={() => setOpenId(null)} />}
    </div>
  );
}
