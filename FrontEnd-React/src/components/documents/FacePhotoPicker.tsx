import { useRef, useState, type ReactNode } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { FeatureGate } from "../../features/FeatureGate";
import { getApiError } from "../../utils/apiErrors";
import { cn } from "../../utils/helpers";
import { MAX_PHOTO_BYTES, shrinkPhoto } from "../../utils/image";
import { useAsk } from "../ui/useAsk";
import { ZoomPhoto } from "../ui/ZoomPhoto";

/**
 * A round photo of a person (2026-12-27), or `drawn` (the drawn boy or girl, man or woman) when there is none. With `onPick` it has a pencil that
 * chooses a picture (made small in the browser first) and, under a photo, Remove. What happens to the picture is the owner's: the student's page
 * saves a parent's at once (`ParentPhotoField`), Add student keeps the student's and the parents' until the child is admitted.
 */
export function FacePhotoPicker({
  name,
  drawn,
  photo,
  onPick,
  onRemove,
  busy = false,
  size = "md",
}: {
  /** Whose photo it is, for the words a screen reader says ("this person" when empty). */
  name: string;
  drawn: ReactNode;
  photo: string | null;
  /** Left out: the photo is only looked at. A rejected promise is shown under it. */
  onPick?: (picture: Blob, fileName: string) => unknown;
  onRemove?: () => unknown;
  busy?: boolean;
  /** md: a parent's card; lg: the student on Add student. */
  size?: "md" | "lg";
}) {
  const input = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const sure = useAsk();
  const who = name.trim() || "this person";

  async function run(action: () => unknown, failed: string) {
    setProblem(null);
    try {
      await action();
    } catch (err) {
      setProblem(getApiError(err)?.message ?? failed);
    }
  }

  async function choose(file: File | undefined) {
    if (input.current) input.current.value = "";
    if (!file || !onPick) return;
    setProblem(null);
    const small = await shrinkPhoto(file);
    if (small.size > MAX_PHOTO_BYTES) {
      setProblem("The photo is too big. Choose a smaller picture.");
      return;
    }
    await run(() => onPick(small, file.name), "The photo could not be saved. Please try again.");
  }

  return (
    <div className="flex shrink-0 flex-col items-center gap-1">
      <div className="relative">
        <span className={cn("flex items-center justify-center overflow-hidden rounded-full border-2 border-surface bg-surface-muted shadow-sm", size === "lg" ? "size-20" : "size-14")}>
          {photo ? <ZoomPhoto src={photo} alt={`Photo of ${who}`} title={who} /> : drawn}
        </span>
        {onPick && (
          <FeatureGate feature="photoUpload">
            <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" aria-label={`Choose a photo of ${who}`} className="sr-only" onChange={(e) => void choose(e.target.files?.[0])} />
            <button
              type="button"
              aria-label={photo ? `Change the photo of ${who}` : `Add a photo of ${who}`}
              disabled={busy}
              onClick={() => input.current?.click()}
              className={cn(
                "absolute flex items-center justify-center rounded-full border-2 border-surface bg-primary text-white shadow-card hover:bg-primary-hover disabled:opacity-60",
                size === "lg" ? "bottom-0 right-0 size-7" : "-bottom-0.5 -right-0.5 size-6"
              )}
            >
              <Pencil className={size === "lg" ? "size-3.5" : "size-3"} aria-hidden />
            </button>
          </FeatureGate>
        )}
      </div>
      {onPick && onRemove && photo && (
        <button type="button" aria-label={`Remove the photo of ${who}`} disabled={busy} onClick={() => sure.ask({ say: `The photo of ${who} will be removed.`, yes: "Yes, remove", danger: true }, () => run(onRemove, "The photo could not be removed. Please try again."))} className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-foreground-muted hover:text-danger disabled:opacity-60">
          <Trash2 className="size-3" aria-hidden />
          Remove
        </button>
      )}
      {problem && (
        <p role="alert" className="max-w-32 text-center text-[11px] text-danger">
          {problem}
        </p>
      )}
      {sure.dialog}
    </div>
  );
}
