import { useCallback, useContext, useEffect, type ReactNode } from "react";
import { UNSAFE_DataRouterContext as DataRouterContext, useBlocker, type BlockerFunction } from "react-router";
import { TriangleAlert } from "lucide-react";
import { Button } from "@heroui/react";
import { ModalFrame } from "./ModalFrame";

/** The one question before something typed is thrown away (2026-12-27, the owner): Stay, or Discard changes. */
export function DiscardDialog({ onStay, onDiscard, children }: { onStay: () => void; onDiscard: () => void; children?: ReactNode }) {
  return (
    <ModalFrame
      title="Discard changes?"
      icon={TriangleAlert}
      tone="danger"
      onClose={onStay}
      footer={
        <>
          <Button variant="secondary" onPress={onStay}>
            Stay
          </Button>
          <Button variant="danger" onPress={onDiscard}>
            Discard changes
          </Button>
        </>
      }
    >
      <div className="space-y-2 text-sm text-foreground-muted">{children ?? <p>What you changed here is not saved. If you leave now, it is lost.</p>}</div>
    </ModalFrame>
  );
}

/**
 * The person is leaving themselves: a click, a key, or the browser's Back. A page that goes on by itself after its save (the answer of the
 * server came, no click is being handled) is not asked, though what was typed is still in its boxes.
 */
const byThePerson = (action: string) => action === "POP" || window.event instanceof UIEvent;

/**
 * Put on a page with a form: while `when` is true, going anywhere else (Back, the trail, the menu, a link, the browser's Back) asks first,
 * and closing or reloading the tab gets the browser's own question. `params` are the parts of the address after `?` that also close this
 * form (Settings' `tab`). `children` say what is lost, when it is more than the usual words. Drawn outside a data router (a test), it does nothing.
 */
export function LeaveGuard({ when, params, children }: { when: boolean; params?: readonly string[]; children?: ReactNode }) {
  const router = useContext(DataRouterContext);
  return when && router ? (
    <Asking params={params} reload>
      {children}
    </Asking>
  ) : null;
}

/** The same for a dialog that is open over a page: only the browser's Back can leave it. `isTyped` is asked at that moment. */
export function DialogLeaveGuard({ isTyped }: { isTyped: () => boolean }) {
  const router = useContext(DataRouterContext);
  return router ? <Asking isTyped={isTyped} /> : null;
}

function Asking({ params, isTyped, reload = false, children }: { params?: readonly string[]; isTyped?: () => boolean; reload?: boolean; children?: ReactNode }) {
  const watched = params?.join(" ") ?? "";
  const blocker = useBlocker(
    useCallback<BlockerFunction>(
      ({ currentLocation: from, nextLocation: to, historyAction }) => {
        if (isTyped) return historyAction === "POP" && isTyped();
        const [was, next] = [new URLSearchParams(from.search), new URLSearchParams(to.search)];
        const leaves = from.pathname !== to.pathname || watched.split(" ").some((name) => name !== "" && was.get(name) !== next.get(name));
        return leaves && byThePerson(historyAction);
      },
      [isTyped, watched]
    )
  );
  useEffect(() => {
    if (!reload) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [reload]);
  if (blocker.state !== "blocked") return null;
  return (
    <DiscardDialog onStay={() => blocker.reset()} onDiscard={() => blocker.proceed()}>
      {children}
    </DiscardDialog>
  );
}
