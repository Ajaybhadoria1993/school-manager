import { FeatureGate } from "../../features/FeatureGate";
import { useRef, useState } from "react";
import { ImagePlus, Loader2, Trash2 } from "lucide-react";
import { useRemoveLogoMutation, useSaveLogoMutation } from "../../redux/api/onboardingApi";
import { API_URL } from "../../redux/api/baseQueryWithReauth";
import { getApiError } from "../../utils/apiErrors";
import { shrinkLogo } from "../../utils/image";
import { cn } from "../../utils/helpers";
import { ConfirmModal } from "../classes/ConfirmModal";

/**
 * The school's logo, for its report cards, certificates and receipts. Optional. Small: one square the size of a box, which is the button
 * (an icon to upload, the logo itself to change it), and a bin beside it once there is one. It saves as soon as a picture is chosen, on its
 * own (it is not a box of the form), so going Back and forth never loses it. Any picture can be chosen: a big one is made smaller in the
 * browser first (`shrinkLogo`). Taking it away asks first (a window).
 */
export function LogoField({ logoUrl }: { logoUrl: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [saveLogo, saving] = useSaveLogoMutation();
  const [removeLogo, removing] = useRemoveLogoMutation();
  const [asking, setAsking] = useState(false);
  const [shrinking, setShrinking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const busy = saving.isLoading || removing.isLoading || shrinking;

  async function choose(file: File | undefined) {
    if (input.current) input.current.value = "";
    if (!file) return;
    setProblem(null);
    setShrinking(true);
    const picture = await shrinkLogo(file);
    setShrinking(false);
    if (!picture) {
      setProblem("This picture could not be read. Choose a PNG, JPG or WebP picture.");
      return;
    }
    const form = new FormData();
    form.append("logo", picture, file.name);
    try {
      await saveLogo(form).unwrap();
    } catch (err) {
      setProblem(getApiError(err)?.message ?? "The logo could not be saved. Please try again.");
    }
  }

  /** The window's answer: the logo goes (a refusal is said in the window, which stays open). */
  async function remove() {
    setProblem(null);
    await removeLogo().unwrap();
  }

  const action = logoUrl ? "Change logo" : "Upload logo";
  return (
    <div>
      <p className="mb-1.5 whitespace-nowrap text-sm font-semibold text-foreground">
        School logo <span className="font-normal text-foreground-muted">(optional)</span>
      </p>
      <div className="flex items-center gap-2">
        <FeatureGate feature="photoUpload">
        <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" aria-label="Choose a logo" className="sr-only" onChange={(e) => choose(e.target.files?.[0])} />
        <button
          type="button"
          aria-label={action}
          title={action}
          disabled={busy}
          onClick={() => input.current?.click()}
          className={cn(
            "flex size-12 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-xl border bg-white text-primary shadow-card transition-colors hover:border-primary hover:bg-primary-soft disabled:cursor-wait disabled:opacity-70",
            logoUrl ? "border-border" : "border-dashed border-primary/50"
          )}
        >
          {saving.isLoading || shrinking ? (
            <Loader2 className="size-5 animate-spin" aria-hidden />
          ) : logoUrl ? (
            <img src={`${API_URL}${logoUrl}`} alt="School logo" className="size-full object-contain" />
          ) : (
            <ImagePlus className="size-5" aria-hidden />
          )}
        </button>
        </FeatureGate>
        {logoUrl && (
          <button
            type="button"
            aria-label="Remove"
            title="Remove logo"
            disabled={busy}
            onClick={() => setAsking(true)}
            className="flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-lg text-foreground-muted transition-colors hover:bg-danger-soft hover:text-danger disabled:cursor-wait disabled:opacity-60"
          >
            {removing.isLoading ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Trash2 className="size-4" aria-hidden />}
          </button>
        )}
      </div>
      {/* As wide as the box above, whatever it says (a long message does not widen the row it is in). */}
      {problem && (
        <p role="alert" className="mt-1.5 w-0 min-w-full text-xs font-medium text-danger">
          {problem}
        </p>
      )}
      {asking && (
        <ConfirmModal title="Remove the school logo?" confirmLabel="Remove the logo" onClose={() => setAsking(false)} onConfirm={remove}>
          <p>The logo is taken off the report cards, certificates and receipts. You can upload one again at any time.</p>
        </ConfirmModal>
      )}
    </div>
  );
}
