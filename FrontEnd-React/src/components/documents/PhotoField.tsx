import { FeatureGate } from "../../features/FeatureGate";
import { useRef, useState } from "react";
import { ImagePlus, Pencil, Trash2 } from "lucide-react";
import { useGetStudentPhotoQuery, useRemoveStudentPhotoMutation, useSaveStudentPhotoMutation } from "../../redux/api/documentsApi";
import { getApiError } from "../../utils/apiErrors";
import { MAX_PHOTO_BYTES, shrinkPhoto } from "../../utils/image";
import type { Gender } from "../../types";
import { GenderAvatar } from "../students/GenderAvatar";
import { Button } from "../ui/Button";
import { useAsk } from "../ui/useAsk";
import { ZoomPhoto } from "../ui/ZoomPhoto";

/**
 * A student's photo, for their ID card: shown small, with Upload / Change / Remove for a person who may edit students. A chosen picture is made small
 * in the browser first and saved at once, on its own (it is not a box of the student's form). With no photo, a drawn boy or girl shows when the
 * `gender` is known. `variant="hero"` is the big round picture at the top of the student's page, with a pencil on it that changes the photo.
 */
export function PhotoField({ studentId, name, canChange, gender, variant = "card" }: { studentId: string; name: string; canChange: boolean; gender?: Gender | null; variant?: "card" | "hero" }) {
  const input = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const res = useGetStudentPhotoQuery(studentId);
  const [save, saving] = useSaveStudentPhotoMutation();
  const [remove, removing] = useRemoveStudentPhotoMutation();
  const photo = res.data?.data.photo ?? null;
  const busy = saving.isLoading || removing.isLoading;
  const sure = useAsk();
  const askTake = () => sure.ask({ say: `The photo of ${name} will be removed.`, yes: "Yes, remove", danger: true }, take);

  async function choose(file: File | undefined) {
    if (input.current) input.current.value = "";
    if (!file) return;
    setProblem(null);
    const small = await shrinkPhoto(file);
    if (small.size > MAX_PHOTO_BYTES) {
      setProblem("The photo is too big. Choose a smaller picture.");
      return;
    }
    const body = new FormData();
    body.append("photo", small, file.name);
    try {
      await save({ studentId, body }).unwrap();
    } catch (err) {
      setProblem(getApiError(err)?.message ?? "The photo could not be saved. Please try again.");
    }
  }

  async function take() {
    setProblem(null);
    try {
      await remove(studentId).unwrap();
    } catch (err) {
      setProblem(getApiError(err)?.message ?? "The photo could not be removed. Please try again.");
    }
  }

  if (variant === "hero") {
    return (
      <div className="flex shrink-0 flex-col items-center gap-1.5">
        <div className="relative">
          <span className="flex size-28 items-center justify-center overflow-hidden rounded-full border-4 border-surface bg-surface-muted shadow-card">
            {photo ? <ZoomPhoto src={photo} alt={`Photo of ${name}`} title={name} /> : <GenderAvatar gender={gender} />}
          </span>
          {canChange && (
            <FeatureGate feature="photoUpload">
              <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" aria-label="Choose a photo" className="sr-only" onChange={(e) => void choose(e.target.files?.[0])} />
              <button
                type="button"
                aria-label={photo ? "Change photo" : "Add photo"}
                disabled={busy}
                onClick={() => input.current?.click()}
                className="absolute bottom-1 right-1 flex size-8 items-center justify-center rounded-full border-2 border-surface bg-primary text-white shadow-card hover:bg-primary-hover disabled:opacity-60"
              >
                <Pencil className="size-3.5" aria-hidden />
              </button>
            </FeatureGate>
          )}
        </div>
        {canChange && photo && (
          <button type="button" aria-label="Remove the photo" disabled={busy} onClick={askTake} className="inline-flex items-center gap-1 text-xs font-semibold text-foreground-muted hover:text-danger disabled:opacity-60">
            <Trash2 className="size-3.5" aria-hidden />
            Remove
          </button>
        )}
        {problem && (
          <p role="alert" className="max-w-40 text-center text-xs text-danger">
            {problem}
          </p>
        )}
        {sure.dialog}
      </div>
    );
  }

  return (
    <div className="flex items-center gap-3">
      <span className="flex h-20 w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-surface-muted/60">
        {photo ? <ZoomPhoto src={photo} alt={`Photo of ${name}`} title={name} /> : gender !== undefined ? <GenderAvatar gender={gender} /> : <ImagePlus className="size-5 text-foreground-muted/60" aria-hidden />}
      </span>
      {canChange && (
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <FeatureGate feature="photoUpload">
            <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" aria-label="Choose a photo" className="sr-only" onChange={(e) => void choose(e.target.files?.[0])} />
            <Button type="button" variant="outline" size="sm" loading={saving.isLoading} disabled={busy} onClick={() => input.current?.click()}>
              {photo ? "Change photo" : "Add photo"}
            </Button>
            </FeatureGate>
            {photo && (
              <Button type="button" variant="ghost" size="sm" aria-label="Remove the photo" loading={removing.isLoading} disabled={busy} onClick={askTake}>
                <Trash2 className="size-4" aria-hidden />
              </Button>
            )}
          </div>
          {problem && (
            <p role="alert" className="text-xs text-danger">
              {problem}
            </p>
          )}
          {sure.dialog}
        </div>
      )}
    </div>
  );
}
