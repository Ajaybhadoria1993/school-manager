import { useState } from "react";
import { useDecideSpecialFeesMutation } from "../../../redux/api/feesApi";
import type { SpecialFeesAnswer, SpecialFeesDecision } from "../../../types";
import { plural } from "../../../utils/academics";
import { useToast } from "../../ui/toast-context";

/** The server takes this many students at a time. */
const AT_ONCE = 500;

/**
 * Keeps students' special fees, or goes back to the class fees, and says how it went. Whoever could not be changed stays as they were, with the
 * reason in `left` (by student). A refused request is thrown, for the window or the row that asked.
 */
export function useDecide() {
  const { push } = useToast();
  const [send, { isLoading: busy }] = useDecideSpecialFeesMutation();
  const [left, setLeft] = useState<Record<string, string>>({});

  async function decide(studentIds: string[], keep: boolean, was: SpecialFeesDecision["was"] = "waiting") {
    let done = 0;
    const stuck: SpecialFeesAnswer["left"] = [];
    for (let at = 0; at < studentIds.length; at += AT_ONCE) {
      const { data } = await send({ studentIds: studentIds.slice(at, at + AT_ONCE), keep, was }).unwrap();
      done += data.done;
      stuck.push(...data.left);
    }
    setLeft((now) => ({ ...Object.fromEntries(Object.entries(now).filter(([id]) => !studentIds.includes(id))), ...Object.fromEntries(stuck.map((x) => [x.studentId, x.why])) }));
    if (done > 0) push("success", `${keep ? "Fees kept" : "Class fees brought back"} for ${plural(done, "student")}`);
    if (stuck.length > 0) push("info", stuck.length === 1 ? `Nothing changed for ${stuck[0].name}. The reason is under their name.` : `Nothing changed for ${stuck.length} students. The reasons are under their names.`);
    if (done === 0 && stuck.length === 0) push("info", "Someone has already decided this.");
  }

  return { decide, left, busy };
}

export type Decide = ReturnType<typeof useDecide>["decide"];
