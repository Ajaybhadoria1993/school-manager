import { useSyncExternalStore } from "react";
import { Check, Upload } from "lucide-react";
import { subscribeUpload, uploadNow } from "../../utils/uploadProgress";
import { cn } from "../../utils/helpers";

const RADIUS = 26;
const AROUND = 2 * Math.PI * RADIUS;
const WORDS = { sending: "Uploading...", saving: "Saving, please wait...", done: "Uploaded" };

/** The loader of every upload of a photo, document or sheet: a ring that fills from 1 to 100 per cent. */
export function UploadProgress() {
  const upload = useSyncExternalStore(subscribeUpload, uploadNow);
  if (!upload) return null;
  const { percent, stage } = upload;
  const done = stage === "done";

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-6 z-[110] flex justify-center px-4">
      <div className="pop-in flex w-full max-w-xs items-center gap-4 rounded-2xl border border-border bg-surface px-4 py-3 shadow-float">
        <div
          role="progressbar"
          aria-label="Upload"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          className="relative grid size-16 shrink-0 place-items-center"
        >
          <svg viewBox="0 0 64 64" className="absolute inset-0 -rotate-90" aria-hidden>
            <circle cx="32" cy="32" r={RADIUS} fill="none" strokeWidth="6" className="stroke-border" />
            <circle
              cx="32"
              cy="32"
              r={RADIUS}
              fill="none"
              strokeWidth="6"
              strokeLinecap="round"
              strokeDasharray={AROUND}
              strokeDashoffset={AROUND * (1 - percent / 100)}
              className={cn("transition-[stroke-dashoffset] duration-300 ease-out", done ? "stroke-success" : "stroke-primary", stage === "saving" && "animate-pulse")}
            />
          </svg>
          <span className="text-sm font-bold tabular-nums text-foreground">{percent}%</span>
        </div>
        <div className="flex min-w-0 items-center gap-2 text-sm font-semibold text-foreground" role="status">
          {done ? <Check className="size-4 shrink-0 text-success" aria-hidden /> : <Upload className="size-4 shrink-0 animate-bounce text-primary motion-reduce:animate-none" aria-hidden />}
          {WORDS[stage]}
        </div>
      </div>
    </div>
  );
}
