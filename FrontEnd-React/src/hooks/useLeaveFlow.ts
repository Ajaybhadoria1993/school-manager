import { useState } from "react";
import type { LeaveFees, OwingStudent } from "../types";
import { getApiError } from "../utils/apiErrors";

/**
 * Making students inactive, or transferring one, when fees may be due: with something due the person is warned (the window asks twice)
 * before anything is sent, and the server's own "fees are due" opens the same warnings. `send` does the request; `onSent` runs after it.
 */
export function useLeaveFlow({ send, onSent }: { send: (fees: LeaveFees) => Promise<unknown>; onSent: () => void }) {
  const [warning, setWarning] = useState<{ owing: OwingStudent[]; fees: LeaveFees } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function attempt(fees: LeaveFees) {
    setError(null);
    setBusy(true);
    try {
      await send(fees);
      onSent();
    } catch (err) {
      const problem = getApiError(err);
      if (problem?.code === "FEES_DUE" && Array.isArray(problem.details)) setWarning({ owing: problem.details as OwingStudent[], fees });
      else setError(problem?.message ?? "Could not save. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return {
    warning,
    error,
    busy,
    /** `owing`: who is already known to owe (the one student's window shows the sum). */
    start: (fees: LeaveFees, owing: OwingStudent[] = []) => {
      setError(null);
      if (owing.length > 0) setWarning({ owing, fees });
      else void attempt(fees);
    },
    confirm: (duesReason: string) => void attempt({ ...warning!.fees, duesReason }),
    back: () => {
      setWarning(null);
      setError(null);
    },
  };
}
