import { useEffect, useState } from "react";
import { Eye, ImageOff } from "lucide-react";
import { useGetPickupPhotoMutation } from "../../redux/api/studentPickupApi";
import { getApiError } from "../../utils/apiErrors";
import { formatDateTime } from "../../utils/status";
import { AppModal } from "../ui/AppModal";
import { Skeleton } from "../ui/Skeleton";
import { ZoomPhoto } from "../ui/ZoomPhoto";

/** One pickup as the Preview shows it: from the student list (today's) or from the register. */
export interface PickupView {
  id: string;
  studentName: string;
  admissionNumber: string;
  classLabel: string;
  pickedUpByName: string;
  relation: string;
  byParent: boolean;
  mobile: string | null;
  note: string | null;
  hasPhoto: boolean;
  releasedByName: string;
  releasedAt: string;
}

function Line({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 border-b border-border/70 py-2 last:border-0">
      <dt className="text-xs font-semibold uppercase tracking-wide text-foreground-muted">{label}</dt>
      <dd className="min-w-0 text-right text-sm font-semibold text-foreground">{children}</dd>
    </div>
  );
}

/**
 * Preview of a pickup (2026-12-27, the owner: "ek button preview ka, modal open ho jismein details + agar koi image ho to wo bhi"): the child,
 * who took them and how related, when, who of the school handed them over, the note, and the photo of the person when one was taken.
 */
export function PickupPreview({ pickup, onClose }: { pickup: PickupView; onClose: () => void }) {
  const [load, state] = useGetPickupPhotoMutation();
  const [url, setUrl] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    if (!pickup.hasPhoto) return;
    let live = true;
    let made: string | null = null;
    load(pickup.id)
      .unwrap()
      .then((u) => {
        made = u;
        if (live) setUrl(u);
        else URL.revokeObjectURL(u);
      })
      .catch((err) => live && setProblem(getApiError(err)?.message ?? "Could not open the photo."));
    return () => {
      live = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [pickup.hasPhoto, pickup.id, load]);

  return (
    <AppModal title={`Pickup · ${pickup.studentName}`} icon={Eye} size="lg" onClose={onClose}>
      <div className="grid gap-5 sm:grid-cols-[minmax(0,1fr)_16rem]">
        <dl>
          <Line label="Student">{pickup.studentName}</Line>
          <Line label="Class">{pickup.classLabel}</Line>
          <Line label="Admission no.">{pickup.admissionNumber}</Line>
          <Line label="Picked up at">{formatDateTime(pickup.releasedAt)}</Line>
          <Line label="Picked up by">
            {pickup.pickedUpByName}
            {pickup.byParent && <span className="ml-1.5 rounded-full bg-success-soft px-2 py-0.5 text-[11px] font-semibold text-success">Parent</span>}
          </Line>
          <Line label="Relation">{pickup.relation}</Line>
          {pickup.mobile && <Line label="Mobile">+91 {pickup.mobile}</Line>}
          {pickup.note && <Line label="Note">{pickup.note}</Line>}
          <Line label="Handed over by">{pickup.releasedByName}</Line>
        </dl>
        <div className="flex aspect-[3/4] items-center justify-center overflow-hidden rounded-2xl border border-border bg-surface-muted/60">
          {!pickup.hasPhoto ? (
            <p className="flex flex-col items-center gap-2 px-4 text-center text-sm text-foreground-muted">
              <ImageOff className="size-6" aria-hidden />
              No photo was taken.
            </p>
          ) : url ? (
            <ZoomPhoto src={url} alt={`Photo of ${pickup.pickedUpByName}, who collected ${pickup.studentName}`} title={`${pickup.pickedUpByName} (${pickup.relation})`} />
          ) : problem ? (
            <p className="px-4 text-center text-sm text-danger">{problem}</p>
          ) : (
            <Skeleton className="size-full" />
          )}
        </div>
      </div>
      {state.isLoading && <span className="sr-only" role="status">Loading the photo</span>}
    </AppModal>
  );
}
