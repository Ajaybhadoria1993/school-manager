import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Button as HeroButton } from "@heroui/react";
import { CircleAlert } from "lucide-react";
import { Button } from "./Button";
import { DialogLeaveGuard, DiscardDialog } from "./LeaveGuard";
import { ModalFrame, type ModalFrameProps } from "./ModalFrame";
import { useTypedCheck } from "./useTypedCheck";

/** Closing a dialog by hand: `leave` runs at once when nothing was typed in it, else once the person chose Discard changes. */
const AskFirstContext = createContext<((leave: () => void) => void) | null>(null);

/**
 * The frame of every dialog of the signed-in app (HeroUI Modal, so it covers the whole screen and traps focus).
 * Pass the form as children and the buttons as `footer`. While `busy` it cannot be closed by accident.
 * Mount it fresh each time it opens (render it only while it is wanted), so a form always starts empty.
 * With something typed in it, the cross, Escape, a click outside, its Cancel (`CancelButton`) and the browser's Back ask first (2026-12-27, the
 * owner); `asks={false}` for a window that only shows things or keeps each change at once.
 */
export function AppModal({ asks = true, onClose, children, footer, ...frame }: Omit<ModalFrameProps, "watch"> & { asks?: boolean }) {
  const { touched, isTyped, watch } = useTypedCheck();
  const [leaving, setLeaving] = useState<{ go: () => void } | null>(null);
  const askFirst = useMemo(() => (leave: () => void) => (asks && isTyped() ? setLeaving({ go: leave }) : leave()), [asks, isTyped]);
  return (
    <AskFirstContext.Provider value={askFirst}>
      <ModalFrame {...frame} footer={footer} watch={watch} onClose={() => askFirst(onClose)}>
        {children}
      </ModalFrame>
      {asks && touched && <DialogLeaveGuard isTyped={isTyped} />}
      {leaving && (
        <DiscardDialog
          onStay={() => setLeaving(null)}
          onDiscard={() => {
            setLeaving(null);
            leaving.go();
          }}
        />
      )}
    </AskFirstContext.Provider>
  );
}

/** A dialog's Cancel: asks first when something was typed. `look` is the row of buttons it stands in: HeroUI's ("secondary") or the app's own ("outline"). */
export function CancelButton({ onClose, disabled, look = "outline", className, children = "Cancel" }: { onClose: () => void; disabled?: boolean; look?: "secondary" | "outline"; className?: string; children?: ReactNode }) {
  const askFirst = useContext(AskFirstContext);
  const press = () => (askFirst ? askFirst(onClose) : onClose());
  return look === "secondary" ? (
    <HeroButton variant="secondary" className={className} onPress={press} isDisabled={disabled}>
      {children}
    </HeroButton>
  ) : (
    <Button type="button" variant="outline" className={className} onClick={press} disabled={disabled}>
      {children}
    </Button>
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
