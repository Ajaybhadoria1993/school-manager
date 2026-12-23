import { useCallback, useState, type ReactNode } from "react";
import { Printer, FileText } from "lucide-react";
import { AppModal } from "../ui/AppModal";
import { Button } from "../ui/Button";
import { PrintPortal } from "./PrintPortal";

/**
 * A document on screen with a Print button: the person reads it first, then prints it (or saves it as a PDF from the browser's print window). What is
 * printed is the same documents, laid out on their own pages; nothing else of the app is printed.
 */
export function DocumentDialog({
  title,
  onClose,
  children,
  extra,
  printLabel = "Print",
  actions,
  ready = true,
  compact = false,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  extra?: ReactNode;
  /** What the print button is called ("Download / Print" where the file is what the person is after). */
  printLabel?: string;
  /** More buttons, before Print. */
  actions?: ReactNode;
  /** `false` while there is nothing to print yet. */
  ready?: boolean;
  /** A window in the middle of the screen, not the whole screen (a fee receipt or bill, 2026-12-07, owner: "chhota karo"). */
  compact?: boolean;
}) {
  const [printing, setPrinting] = useState(false);
  const done = useCallback(() => setPrinting(false), []);
  return (
    <AppModal
      title={title}
      icon={FileText}
      size={compact ? "lg" : "cover"}
      wide={compact}
      inlineHeader={compact}
      onClose={onClose}
      footer={
        <>
          {actions}
          <Button variant="outline" onClick={() => setPrinting(true)} disabled={!ready}>
            <Printer className="size-4" aria-hidden />
            {printLabel}
          </Button>
          <Button onClick={onClose}>Done</Button>
        </>
      }
    >
      {extra}
      <div className="overflow-x-auto">{children}</div>
      {printing && <PrintPortal onDone={done}>{children}</PrintPortal>}
    </AppModal>
  );
}
