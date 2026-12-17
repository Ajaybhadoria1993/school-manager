import { FeatureGate } from "../../../features/FeatureGate";
import { useRef } from "react";
import { Circle, CircleCheck, Upload } from "lucide-react";
import { cn } from "../../../utils/helpers";
import { Button } from "../../ui/Button";

/** The pieces of a profile card (a student's, a teacher's): a row with its tick, and the button that takes a file. */

/** A button that opens the file chooser: the chooser itself is out of sight. */
export function Choose({
  label,
  accept,
  disabled,
  busy,
  again,
  onFile,
  name = `Upload ${label}`,
  feature = "documentUpload",
}: {
  /** Which switch of the super admin turns this chooser off. */
  feature?: "documentUpload" | "photoUpload";
  label: string;
  accept: string;
  disabled: boolean;
  busy: boolean;
  again: boolean;
  onFile: (file: File) => void;
  /** What the button is called when nothing has come yet. */
  name?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <FeatureGate feature={feature}>
      <input
        ref={input}
        type="file"
        accept={accept}
        aria-label={`Choose a file for ${label}`}
        className="sr-only"
        tabIndex={-1}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) onFile(file);
        }}
      />
      {again ? (
        <button type="button" className={iconButton} disabled={disabled} aria-label={`Upload ${label} again`} title="Upload again" onClick={() => input.current?.click()}>
          <Upload className="size-4" aria-hidden />
        </button>
      ) : (
        <Button type="button" variant="outline" size="sm" loading={busy} disabled={disabled} aria-label={name} onClick={() => input.current?.click()}>
          {!busy && <Upload className="size-3.5" aria-hidden />}
          Upload
        </Button>
      )}
    </FeatureGate>
  );
}

export const iconButton =
  "inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-foreground-muted transition-colors hover:bg-surface-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20 disabled:opacity-50";

export function Item({ label, done, note, children }: { label: string; done: boolean; note?: string; children?: React.ReactNode }) {
  return (
    <li className="flex min-h-11 items-center gap-2.5 py-1.5">
      {done ? <CircleCheck className="size-5 shrink-0 text-success" aria-label="Done" /> : <Circle className="size-5 shrink-0 text-warning" aria-label="Pending" />}
      <span className="min-w-0 flex-1">
        <span className={cn("block text-sm leading-snug", done ? "font-medium text-foreground" : "font-semibold text-foreground")}>{label}</span>
        {note && <span className="block truncate text-xs text-foreground-muted">{note}</span>}
      </span>
      {children}
    </li>
  );
}

export const receivedOn = (moment: string) => new Date(moment).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });

export type Side = "front" | "back";

/**
 * A paper's rows: its front, and once the front is in, its optional back side (2026-12-08, the owner: "aage piche dono side ka photo"). The back
 * is not counted in how complete the record is.
 */
export function DocumentRows<F extends { uploadedAt: string }>({
  label,
  front,
  back,
  children,
}: {
  label: string;
  front: F | null;
  back: F | null;
  children: (side: Side, file: F | null, label: string) => React.ReactNode;
}) {
  return (
    <>
      <Item label={label} done={!!front} note={front ? `Received ${receivedOn(front.uploadedAt)}` : undefined}>
        {children("front", front, label)}
      </Item>
      {front && (
        <Item label={`${label} (back side)`} done={!!back} note={back ? `Received ${receivedOn(back.uploadedAt)}` : "Optional"}>
          {children("back", back, `${label} (back side)`)}
        </Item>
      )}
    </>
  );
}
