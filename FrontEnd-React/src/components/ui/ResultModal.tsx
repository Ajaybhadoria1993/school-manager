import { useCallback, useState, type ReactNode } from "react";
import { CircleAlert, CircleCheck, type LucideIcon } from "lucide-react";
import { Button } from "@heroui/react";
import { AppModal } from "./AppModal";

/** What to do next, beside OK (Arrange periods after a teacher's leave is approved): the main button then. */
export interface ResultNext {
  label: string;
  icon: LucideIcon;
  go: () => void;
}

interface Result {
  ok: boolean;
  title: string;
  message: ReactNode;
  next?: ResultNext;
}

/**
 * The window that says how an action ended (2026-11-04, the user: "show a proper modal with every action"): its title is what happened
 * ("Leave sent", "Attendance saved") or why it did not, a line under it, and one OK (with `next`, that button beside it). `show` opens it; render `modal` once on the page.
 */
export function useResultModal() {
  const [result, setResult] = useState<Result | null>(null);
  const show = useCallback((next: Result) => setResult(next), []);
  const done = useCallback((title: string, message: ReactNode, next?: ResultNext) => setResult({ ok: true, title, message, next }), []);
  const failed = useCallback((title: string, message: ReactNode) => setResult({ ok: false, title, message }), []);
  const next = result?.next;
  const modal = result ? (
    <AppModal
      title={result.title}
      icon={result.ok ? CircleCheck : CircleAlert}
      tone={result.ok ? "primary" : "danger"}
      size="sm"
      onClose={() => setResult(null)}
      footer={
        <>
          <Button variant={next ? "secondary" : "primary"} onPress={() => setResult(null)}>
            OK
          </Button>
          {next && (
            <Button
              variant="primary"
              onPress={() => {
                setResult(null);
                next.go();
              }}
            >
              <next.icon className="size-4" aria-hidden />
              {next.label}
            </Button>
          )}
        </>
      }
    >
      <p className="text-sm text-foreground">{result.message}</p>
    </AppModal>
  ) : null;
  return { show, done, failed, modal };
}
