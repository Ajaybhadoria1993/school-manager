import { useEffect, useRef, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { Modal } from "@heroui/react";
import { CircleAlert } from "lucide-react";

/**
 * The frame of every dialog of the signed-in app (HeroUI Modal, so it covers the whole screen and traps focus).
 * Pass the form as children and the buttons as `footer`. While `busy` it cannot be closed by accident.
 * Mount it fresh each time it opens (render it only while it is wanted), so a form always starts empty.
 */
export function AppModal({
  title,
  icon: Icon,
  tone = "primary",
  busy = false,
  size = "md",
  wide = false,
  inlineHeader = false,
  label,
  dialogClassName,
  onClose,
  children,
  footer,
}: {
  title: string;
  icon: LucideIcon;
  /** "danger" for a dialog that deletes something. */
  tone?: "primary" | "danger";
  busy?: boolean;
  /** "cover": the whole screen (a wide table, such as the Excel preview). */
  size?: "sm" | "md" | "lg" | "cover";
  /** Wider than "lg" on a screen that has the room (the date window: ready-made ranges beside two months; the timing windows: a box for each period). */
  wide?: boolean;
  /** The icon and the title on one line, not the icon above the title (a paper's window: less height). */
  inlineHeader?: boolean;
  /** What a screen reader calls the window, when it is more than the heading (the period's window: "Monday, Period 1: choose the subject"). */
  label?: string;
  /** A width of its own when neither "lg" nor `wide` fits (the period window: 44rem, 2026-12-24). */
  dialogClassName?: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
}) {
  // No <Modal> root and no trigger: this dialog is opened by the page (it is rendered only while wanted), and HeroUI's
  // root would wait for a trigger button to press and warn in the console when it finds none.
  return (
    <Modal.Backdrop
      variant="blur"
      isOpen
      isDismissable={!busy}
      isKeyboardDismissDisabled={busy}
      onOpenChange={(next) => {
        if (!next && !busy) onClose();
      }}
    >
      <Modal.Container size={size}>
        <Modal.Dialog aria-label={label ?? title} className={dialogClassName ?? (wide ? "sm:max-w-[52rem]!" : undefined)}>
          <Modal.CloseTrigger />
          <Modal.Header className={inlineHeader ? "flex-row items-center gap-3" : undefined}>
            <Modal.Icon className={tone === "danger" ? "bg-danger-soft text-danger" : "bg-primary-soft text-primary"}>
              <Icon className="size-5" aria-hidden />
            </Modal.Icon>
            <Modal.Heading>{title}</Modal.Heading>
          </Modal.Header>
          <Modal.Body className="space-y-4">{children}</Modal.Body>
          {footer && <Modal.Footer>{footer}</Modal.Footer>}
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}

/** The red note under a form when the server said no. It scrolls itself into view: in a long dialog it sits below what is shown. */
export function ModalError({ message }: { message: string | null }) {
  const note = useRef<HTMLDivElement>(null);
  // `?.()`: not every browser stand-in (the tests') has it.
  useEffect(() => {
    if (message) note.current?.scrollIntoView?.({ block: "nearest" });
  }, [message]);
  if (!message) return null;
  return (
    <div ref={note} className="shrink-0">
      {/* Plainly red (2026-12-25, the owner: the grey note did not read as a refusal). */}
      <div role="alert" className="flex items-start gap-2 rounded-xl border border-danger/30 bg-danger-soft px-3 py-2.5 text-sm font-medium text-danger">
        <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
        <span>{message}</span>
      </div>
    </div>
  );
}
