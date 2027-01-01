import type { HTMLAttributes, ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { Modal } from "@heroui/react";

export interface ModalFrameProps {
  title: string;
  /** Right after the title (the tags of the student the window is about). */
  beside?: ReactNode;
  icon: LucideIcon;
  /** "danger" for a dialog that deletes something, "success" for one that approves. */
  tone?: "primary" | "danger" | "success";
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
  /** Hears the first touch inside the dialog (useTypedCheck). */
  watch?: Pick<HTMLAttributes<HTMLElement>, "onPointerDownCapture" | "onKeyDownCapture">;
}

const TONES = { primary: "bg-primary-soft text-primary", danger: "bg-danger-soft text-danger", success: "bg-success-soft text-success" };

/** How a dialog looks, and nothing else: `AppModal` is the one to use (it also asks before what was typed is thrown away). */
export function ModalFrame({
  title,
  beside,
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
  watch,
}: ModalFrameProps) {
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
            <Modal.Icon className={TONES[tone]}>
              <Icon className="size-5" aria-hidden />
            </Modal.Icon>
            {beside ? (
              <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
                <Modal.Heading>{title}</Modal.Heading>
                {beside}
              </div>
            ) : (
              <Modal.Heading>{title}</Modal.Heading>
            )}
          </Modal.Header>
          <Modal.Body className="space-y-4" {...watch}>
            {children}
          </Modal.Body>
          {footer && <Modal.Footer>{footer}</Modal.Footer>}
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
