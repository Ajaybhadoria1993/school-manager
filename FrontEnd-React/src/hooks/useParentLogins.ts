import { useCallback, useRef, useState } from "react";
import { useMakeParentLoginsMutation } from "../redux/api/studentsApi";
import type { MadeParentLogin, ParentLoginsResult, ParentLoginsTarget } from "../types";
import { getApiError } from "../utils/apiErrors";

/** The most students one request may name (the server's MAX_LOGIN_BATCH). */
export const LOGIN_BATCH = 50;

/** Where a run of making parent logins stands. */
export interface ParentLoginsRun {
  busy: boolean;
  done: boolean;
  made: MadeParentLogin[];
  alreadyHad: number;
  failed: ParentLoginsResult["failed"];
  error: string | null;
}

const IDLE: ParentLoginsRun = { busy: false, done: false, made: [], alreadyHad: 0, failed: [], error: null };

/**
 * Makes parent logins for the students chosen, or for every parent who has none, a part at a time. What was made is kept even when a later
 * part fails: those passwords are shown only now.
 */
export function useParentLogins() {
  const [send] = useMakeParentLoginsMutation();
  const [run, setRun] = useState<ParentLoginsRun>(IDLE);
  const made = useRef<MadeParentLogin[]>([]);

  const make = useCallback(
    async (target: ParentLoginsTarget) => {
      // What was made before on this screen stays on the sheet.
      const sum: ParentLoginsRun = { ...IDLE, busy: true, made: made.current };
      setRun({ ...sum });
      const ask = async (body: ParentLoginsTarget) => {
        const answer = (await send(body).unwrap()).data;
        sum.made = [...sum.made, ...answer.logins];
        made.current = sum.made;
        sum.failed = [...sum.failed, ...answer.failed];
        return answer;
      };
      try {
        if ("all" in target) {
          // Each request answers with how many still have none; one that makes nothing ends it (nothing more can be made).
          for (let first = true, more = true; more; first = false) {
            const answer = await ask(target);
            if (first) sum.alreadyHad = answer.alreadyHad;
            more = answer.remaining > 0 && answer.logins.length > 0;
            setRun({ ...sum });
          }
        } else {
          for (let at = 0; at < target.studentIds.length; at += LOGIN_BATCH) {
            const answer = await ask({ studentIds: target.studentIds.slice(at, at + LOGIN_BATCH) });
            sum.alreadyHad += answer.alreadyHad;
            setRun({ ...sum });
          }
        }
      } catch (err) {
        sum.error = getApiError(err)?.message ?? "Could not make the parent logins.";
      }
      setRun({ ...sum, busy: false, done: true });
    },
    [send]
  );

  return { run, make };
}
