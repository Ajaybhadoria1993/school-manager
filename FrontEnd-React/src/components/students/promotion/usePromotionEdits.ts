import { useMemo, useState } from "react";
import type { Promotion, PromotionChange, PromotionEntry, PromotionOutcome } from "../../../types";
import { needsStream } from "../../../utils/classNumber";
import { noStayIn } from "../../../utils/promotion";

/** What the person has changed on a draft list and not saved yet, and what each student's line says with it. */
export interface PromotionEditor {
  changed: number;
  isChanged: (e: PromotionEntry) => boolean;
  outcomeOf: (e: PromotionEntry) => PromotionOutcome;
  /** The class of a student who goes on; "" while the school has to choose it. */
  classOf: (e: PromotionEntry) => string;
  /** The section picked and not saved yet, else the saved one while the class is the saved one; "" when it is worked out on save. */
  sectionOf: (e: PromotionEntry) => string;
  percentOf: (e: PromotionEntry) => number | null;
  /** The percent on the screen was typed and is not saved yet. */
  isTyped: (e: PromotionEntry) => boolean;
  change: (list: PromotionChange[]) => void;
  /** An outcome pressed: a class picked before stays picked where the school chooses between classes. */
  press: (e: PromotionEntry, outcome: PromotionOutcome) => void;
  typePercent: (e: PromotionEntry, text: string) => void;
  discard: () => void;
  /** Sends what changed (only that, in the order it was changed) and forgets it once it is saved; what was changed again meanwhile stays. Answers what `send` did. */
  save: <T>(send: (entries: PromotionChange[]) => Promise<T>) => Promise<T>;
}

/** The place a change names, as far as it counts for its outcome: a class (and its section) for one who goes on, a section of their own class for one who stays. */
const placeOf = ({ outcome, classId, sectionId }: PromotionChange): Pick<PromotionChange, "classId" | "sectionId"> =>
  outcome === "promote" && classId ? { classId, ...(sectionId ? { sectionId } : {}) } : outcome === "retain" && !classId && sectionId ? { sectionId } : {};

/**
 * Changes stay on the page until Save. A change of a student who left the school meanwhile is forgotten, and while the list cannot be
 * changed (it was sent, or approved, by somebody else) they are put aside: they are there again when it is a draft again.
 */
export function usePromotionEdits(promotion: Promotion, editable: boolean): PromotionEditor {
  const [kept, setKept] = useState<Record<string, PromotionChange>>({});
  const entryOf = useMemo(() => new Map(promotion.entries.map((e) => [e.studentId, e])), [promotion.entries]);
  const edits = useMemo(() => (editable ? Object.fromEntries(Object.entries(kept).filter(([id]) => entryOf.has(id))) : {}), [editable, kept, entryOf]);

  const targetOf = (classId: string) => promotion.targets.find((t) => t.classId === classId);
  const passPercent = promotion.passPercent ?? 33;
  const noStay = noStayIn(promotion.targets, promotion.noStayUpTo?.classId);

  const outcomeOf = (e: PromotionEntry) => edits[e.studentId]?.outcome ?? e.outcome;
  const classOf = (e: PromotionEntry) => {
    const picked = edits[e.studentId]?.classId;
    if (picked) return picked;
    if (e.outcome === "promote") return e.to && !needsStream(e.to.className) ? e.to.classId : "";
    return targetOf(e.from.classId)?.nextId ?? "";
  };
  const sectionOf = (e: PromotionEntry) => {
    const c = edits[e.studentId];
    const picked = c && placeOf(c).sectionId;
    if (picked) return picked;
    const classId = outcomeOf(e) === "promote" ? classOf(e) : e.from.classId;
    return e.to && e.to.classId === classId && e.to.sectionId ? e.to.sectionId : "";
  };

  /** A change that leaves the student as saved is no change, unless somebody has still to decide about them (they joined since, or their class was closed). */
  function change(list: PromotionChange[]) {
    setKept((previous) => {
      const next = { ...previous };
      for (const c of list) {
        const entry = entryOf.get(c.studentId);
        if (!entry) continue;
        // A percent typed before stays when the outcome is pressed after it.
        const percent = c.percent !== undefined ? c.percent : previous[c.studentId]?.percent;
        const typed = percent !== undefined && percent !== (entry.result?.percent ?? null);
        const place = placeOf(c);
        const samePlace = (!place.classId || place.classId === entry.to?.classId) && (!place.sectionId || place.sectionId === entry.to?.sectionId);
        const asks = !!entry.newcomer || !!entry.closedClass;
        const { percent: _percent, ...rest } = c;
        if (!typed && !asks && c.outcome === entry.outcome && samePlace) delete next[c.studentId];
        else next[c.studentId] = typed ? { ...rest, percent } : rest;
      }
      return next;
    });
  }

  /** Picked and not saved yet: it stays picked while a percent is typed (the "7" of "72" is a fail for a moment). */
  const picked = (e: PromotionEntry) => {
    const { classId, sectionId } = edits[e.studentId] ?? {};
    return { ...(classId ? { classId } : {}), ...(classId && sectionId ? { sectionId } : {}) };
  };

  /** A percent typed decides: under the pass percent stays (not where nobody is held back), else goes on, or leaves from the last class. Leave is the family's word: it stays. */
  function typePercent(e: PromotionEntry, text: string) {
    const percent = text === "" ? null : Math.min(100, Math.max(0, Number(text)));
    const last = !!targetOf(e.from.classId)?.last;
    const by = (): PromotionOutcome => {
      if (percent === null) return e.outcome;
      if (outcomeOf(e) === "leave" && !last) return "leave";
      if (percent < passPercent && !noStay(e.from.classId)) return "retain";
      return last ? "leave" : "promote";
    };
    change([{ studentId: e.studentId, outcome: by(), percent, ...picked(e) }]);
  }

  return {
    changed: Object.keys(edits).length,
    isChanged: (e) => e.studentId in edits,
    outcomeOf,
    classOf,
    sectionOf,
    percentOf: (e) => {
      const typed = edits[e.studentId]?.percent;
      return typed !== undefined ? typed : (e.result?.percent ?? null);
    },
    isTyped: (e) => edits[e.studentId]?.percent !== undefined,
    change,
    press: (e, outcome) => change([{ studentId: e.studentId, outcome, ...((targetOf(e.from.classId)?.choices ?? []).length > 0 ? picked(e) : {}) }]),
    typePercent,
    discard: () => setKept({}),
    async save(send) {
      const answer = await send(Object.values(edits).map((c) => ({ studentId: c.studentId, outcome: c.outcome, ...placeOf(c), ...(c.percent !== undefined ? { percent: c.percent } : {}) })));
      setKept((now) => Object.fromEntries(Object.entries(now).filter(([id, c]) => edits[id] !== c)));
      return answer;
    },
  };
}
