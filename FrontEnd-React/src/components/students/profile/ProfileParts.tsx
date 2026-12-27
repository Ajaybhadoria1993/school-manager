import { FeatureGate } from "../../../features/FeatureGate";
import { useRef, useState } from "react";
import { Circle, CircleCheck, Upload } from "lucide-react";
import { cn } from "../../../utils/helpers";
import { Button } from "../../ui/Button";
import { AskDialog } from "../form/AskDialog";

/** The pieces of a profile card (a student's, a teacher's): a row with its tick, and the button that takes a file. */

/**
 * A button that opens the file chooser: the chooser itself is out of sight. A paper already given asks first (2026-12-27, owner: "reupload se
 * pehle pucho are you sure"), for everyone: the file there is replaced by the new one.
 */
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
  const [asking, setAsking] = useState(false);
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
        <button type="button" className={iconButton} disabled={disabled} aria-label={`Upload ${label} again`} title="Upload again" onClick={() => setAsking(true)}>
          <Upload className="size-4" aria-hidden />
        </button>
      ) : (
        <Button type="button" variant="outline" size="sm" loading={busy} disabled={disabled} aria-label={name} onClick={() => input.current?.click()}>
          {!busy && <Upload className="size-3.5" aria-hidden />}
          Upload
        </Button>
      )}
      {asking && (
        <AskDialog title={`Upload ${label} again?`} icon={Upload} confirmLabel="Yes, upload again" onClose={() => setAsking(false)} onConfirm={() => input.current?.click()}>
          <p>The file uploaded now is replaced by the one you choose.</p>
        </AskDialog>
      )}
    </FeatureGate>
  );
}

export const iconButton =
  "inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-foreground-muted transition-colors hover:bg-surface-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20 disabled:opacity-50";

/**
 * One paper or detail: its tick, its name and its buttons on one line; under them, across the whole width, one line of who gave it and when
 * (2026-12-27, owner: the buttons up beside the name, the note on one line).
 */
export function Item({ label, done, note, children }: { label: string; done: boolean; note?: string; children?: React.ReactNode }) {
  return (
    <li className="py-1.5">
      <div className="flex min-h-9 items-center gap-2.5">
        {done ? <CircleCheck className="size-5 shrink-0 text-success" aria-label="Done" /> : <Circle className="size-5 shrink-0 text-warning" aria-label="Pending" />}
        <span className={cn("min-w-0 flex-1 text-sm leading-snug", done ? "font-medium text-foreground" : "font-semibold text-foreground")}>{label}</span>
        {children}
      </div>
      {note && (
        <p className="truncate pl-[30px] text-xs text-foreground-muted" title={note}>
          {note}
        </p>
      )}
    </li>
  );
}

export const receivedOn = (moment: string) => new Date(moment).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });

/** "27 Dec 2026, 1:24 PM" in India. */
const receivedAt = (moment: string) =>
  new Date(moment).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" }).replace(/\b(am|pm)\b/, (m) => m.toUpperCase());

/** Under a paper: who gave it and when for a student's (2026-12-27: by the parent from the app, or by the school's staff), else the day it came. */
const givenNote = (file: { uploadedAt: string; uploadedBy?: "school" | "parent" }) =>
  file.uploadedBy ? `By ${file.uploadedBy === "parent" ? "parent" : "school staff"} · ${receivedAt(file.uploadedAt)}` : `Received ${receivedOn(file.uploadedAt)}`;

export type Side = "front" | "back";

/**
 * A paper's rows: its front, and once the front is in, its optional back side (2026-12-08, the owner: "aage piche dono side ka photo"). The back
 * is not counted in how complete the record is.
 */
export function DocumentRows<F extends { uploadedAt: string; uploadedBy?: "school" | "parent" }>({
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
      <Item label={label} done={!!front} note={front ? givenNote(front) : undefined}>
        {children("front", front, label)}
      </Item>
      {front && (
        <Item label={`${label} (back side)`} done={!!back} note={back ? givenNote(back) : "Optional"}>
          {children("back", back, `${label} (back side)`)}
        </Item>
      )}
    </>
  );
}
