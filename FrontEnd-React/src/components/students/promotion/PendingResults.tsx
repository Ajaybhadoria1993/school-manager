import { useState } from "react";
import { Link } from "react-router";
import { CheckCheck, ChevronDown, CircleAlert, Rocket } from "lucide-react";
import { useCheckLateResultsMutation, useGetPendingResultsQuery, usePromoteClassMutation, useResolveResultMutation } from "../../../redux/api/studentsApi";
import type { ClassChoice, PendingResult, PendingResults as PendingResultsData, ResultRuleInput } from "../../../types";
import { plural, sectionedName } from "../../../utils/academics";
import { getApiError } from "../../../utils/apiErrors";
import { needsStream, streamOf } from "../../../utils/classNumber";
import { cn } from "../../../utils/helpers";
import { heldWords, waitingClasses, whereTo, wholeSchool, type WaitingClass } from "../../../utils/promotion";
import { ConfirmModal } from "../../classes/ConfirmModal";
import { Button, quietButtonClass } from "../../ui/Button";
import { Input } from "../../ui/Input";
import { Notice } from "../../ui/Notice";
import { Select } from "../../ui/Select";
import { useToast } from "../../ui/toast-context";
import { HeldBox } from "./HeldBox";
import { PassOutDialog } from "./PromotionDialogs";
import { PromoteSchoolDialog } from "./PromoteSchoolDialog";
import { ResultRule } from "./ResultRule";
import { OPEN_UP_TO } from "./useFinder";
import { StudentTags } from "../StudentTags";

const problemOf = (err: unknown) => getApiError(err)?.message ?? "Could not save. Please try again.";
const choicesOf = (choices: ClassChoice[]) => choices.map((c) => ({ value: c.classId, label: c.className }));
/** What was typed as a percent: null for a box made empty, undefined for one nobody touched. */
const percentIn = (text: string | undefined) => (text === undefined ? undefined : text === "" ? null : Math.min(100, Math.max(0, Number(text))));

/**
 * Promotion, after the new year has started: the students nobody has promoted yet (or whose result had not come) are in the same class.
 * Last year's result can be read here too, or typed: who failed is held back when the class goes up. The school admin sends up the whole school
 * (`PromoteSchoolDialog`), a class, or one student, all asked about first but the last; who passed the last class leaves the school. Nothing to show draws nothing.
 */
export function PendingResults({ mayEnter }: { mayEnter: boolean }) {
  const { push } = useToast();
  const [check, { isLoading: checking }] = useCheckLateResultsMutation();
  const [problem, setProblem] = useState<string | null>(null);
  /** Who waited when "Promote the whole school" was pressed. */
  const [asking, setAsking] = useState<PendingResult[] | null>(null);
  /** The classes opened or folded by hand; the others go by how many students wait. */
  const [opened, setOpened] = useState<Record<string, boolean>>({});
  /** The percents typed and not sent yet, by student: they go with Check results, and before a whole class goes up, so nobody who failed goes along unseen. */
  const [typed, setTyped] = useState<Record<string, string>>({});
  const data = useGetPendingResultsQuery().data?.data;
  const items = data?.items ?? [];
  if (!data || (items.length === 0 && !asking)) return null;
  const classes = waitingClasses(items);
  const many = items.length > OPEN_UP_TO;
  const percents = items.flatMap((x) => {
    const percent = percentIn(typed[x.studentId]);
    return percent === undefined || percent === x.percent ? [] : [{ studentId: x.studentId, percent }];
  });

  const send = async (rule: ResultRuleInput) => {
    const res = await check({ ...rule, ...(percents.length > 0 ? { percents } : {}) }).unwrap();
    // What was typed meanwhile stays.
    setTyped((now) => Object.fromEntries(Object.entries(now).filter(([id, text]) => text !== typed[id])));
    return res;
  };
  const read = async (rule: ResultRuleInput) => {
    setProblem(null);
    try {
      push("success", (await send(rule)).message ?? "Results read");
    } catch (err) {
      setProblem(problemOf(err));
    }
  };
  /** Who waits, with every percent typed counted; null when that was refused (said in a toast: the press may be far down the page). */
  const settled = async (): Promise<PendingResult[] | null> => {
    if (percents.length === 0) return items;
    try {
      return (await send({ examId: null, passPercent: data.passPercent ?? 33 })).data.items;
    } catch (err) {
      push("error", problemOf(err));
      return null;
    }
  };
  const type = (studentId: string, text: string | undefined) =>
    setTyped(({ [studentId]: _before, ...others }) => (text === undefined ? others : { ...others, [studentId]: text }));

  return (
    <section aria-label="Not promoted yet" className="overflow-hidden rounded-[var(--radius-card)] border border-border bg-surface shadow-card">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-border bg-background px-4 py-3">
        <h2 className="text-section-heading">Not promoted yet</h2>
        {items.length > 0 && <p className="text-xs font-semibold text-foreground-muted">{plural(items.length, "student")}</p>}
        {/* With one class to send up, its own button does it. */}
        {mayEnter && wholeSchool(items).going.length > 1 && (
          <Button size="sm" className="ml-auto" disabled={checking} onClick={() => void settled().then(setAsking)}>
            <Rocket className="size-4" aria-hidden />
            Promote the whole school
          </Button>
        )}
      </div>
      {data.fromYear && items.length > 0 && <LateResults data={data} classes={classes} typedNow={percents.length} problem={problem} busy={checking} onCheck={(rule) => void read(rule)} />}
      {asking && <PromoteSchoolDialog items={asking} onClose={() => setAsking(null)} />}
      {classes.map((c) => {
        const open = !many || !!opened[c.classId];
        return (
          <Waiting
            key={c.classId}
            c={c}
            mayEnter={mayEnter}
            busy={checking}
            open={open}
            onToggle={many ? () => setOpened((now) => ({ ...now, [c.classId]: !open })) : undefined}
            typed={typed}
            onType={type}
            settled={settled}
          />
        );
      })}
    </section>
  );
}

/** Last year's result, read (or typed) now that the new year runs. Nobody is moved by it. */
function LateResults({ data, classes, typedNow, problem, busy, onCheck }: { data: PendingResultsData; classes: WaitingClass[]; typedNow: number; problem: string | null; busy: boolean; onCheck: (rule: ResultRuleInput) => void }) {
  const exam = data.resultExam?.id ?? null;
  const passPercent = data.passPercent ?? 33;
  const top = data.noStayUpTo ?? null;
  const waiting = classes.filter((c) => !streamOf(c.className) && !needsStream(c.className));

  return (
    <div className="space-y-3 border-b border-border px-4 py-3">
      <p className="text-sm text-foreground-muted">Results from {data.fromYear?.name}. Students who failed are held back when you promote a class.</p>
      <ResultRule
        key={`${exam}:${passPercent}:${top?.classId}`}
        id="late"
        exams={data.exams ?? []}
        saved={{ examId: exam, typed: data.items.some((x) => x.percent !== null), passPercent, noStayUpTo: top?.classId ?? null }}
        classes={top && !waiting.some((c) => c.classId === top.classId) ? [...waiting, top] : waiting}
        typedNow={typedNow}
        busy={busy}
        onCheck={onCheck}
      />
      {problem && (
        <Notice tone="danger" role="alert" icon={CircleAlert}>
          {problem}
        </Notice>
      )}
    </div>
  );
}

/** What the page does with the percents typed: `settled` counts them before a whole class is asked about, and answers who waits then. */
interface Typing {
  typed: Record<string, string>;
  onType: (studentId: string, text: string | undefined) => void;
  settled: () => Promise<PendingResult[] | null>;
}

/** Marked Leave: whether they left is said on their own page, not by keeping them in the class. */
const stayersOf = (c: WaitingClass) => c.held.filter((x) => x.held !== "leave");

/** One class of those who wait, with one press for all of it. `onToggle`: it can be folded. */
function Waiting({ c, mayEnter, busy, open, onToggle, typed, onType, settled }: Typing & { c: WaitingClass; mayEnter: boolean; busy: boolean; open: boolean; onToggle?: () => void }) {
  const [toClassId, setToClassId] = useState("");
  /** What is asked about, and the class as it was then. */
  const [asking, setAsking] = useState<{ what: "promote" | "passed" | "stay"; c: WaitingClass } | null>(null);
  const { classId, className, items, going, held, usual, choices, blocked, last } = c;
  const goes = choices.length > 0 ? toClassId || c.nextId : "";
  // Those with a class of their own from the list need none from here.
  const needed = usual.length > 0 || going.length === 0;
  const stayers = stayersOf(c);
  const facts = [...(onToggle || held.length > 0 ? [plural(items.length, "student")] : []), ...(held.length > 0 ? [`${held.length} held back`] : []), ...(choices.length === 0 && c.nextName ? [`moves to ${c.nextName}`] : [])];

  async function ask(what: "promote" | "passed" | "stay") {
    const now = waitingClasses((await settled()) ?? []).find((x) => x.classId === classId);
    if (now && (what !== "stay" || stayersOf(now).length > 0)) setAsking({ what, c: now });
  }

  return (
    <div role="group" aria-label={className} className="border-t border-border first-of-type:border-t-0">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5">
        <h3 className="text-sm font-bold text-foreground">
          {onToggle ? (
            <button type="button" aria-expanded={open} onClick={onToggle} className="flex cursor-pointer items-center gap-2 rounded-md focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20">
              <ChevronDown className={cn("size-4 text-foreground-muted transition-transform", !open && "-rotate-90")} aria-hidden />
              {className}
            </button>
          ) : (
            className
          )}
        </h3>
        {facts.length > 0 && <p className="text-xs font-semibold text-foreground-muted">{facts.join(" · ")}</p>}
        {mayEnter && (
          <div className="ml-auto flex flex-wrap items-center gap-2">
            {stayers.length > 1 && (
              <Button size="sm" variant="outline" disabled={busy} onClick={() => void ask("stay")}>
                Keep the {stayers.length} held back
              </Button>
            )}
            {last ? (
              <Button size="sm" disabled={busy} onClick={() => void ask("passed")}>
                All of {className} passed
              </Button>
            ) : (
              !(blocked && needed) && (
                <>
                  {choices.length > 0 && needed && (
                    <div className="w-52">
                      <Select id={`all-move-to-${classId}`} aria-label={`All of ${className} move to`} value={goes} placeholder="Moves to…" options={choicesOf(choices)} onChange={setToClassId} />
                    </div>
                  )}
                  <Button size="sm" disabled={busy || (choices.length > 0 && needed && !goes)} onClick={() => void ask("promote")}>
                    Promote all of {className}
                  </Button>
                </>
              )
            )}
          </div>
        )}
        {blocked && <p className="w-full text-sm text-foreground-muted">{blocked}</p>}
      </div>
      {open && (
        <ul className="divide-y divide-surface-muted border-t border-surface-muted">
          {items.map((item) => (
            <Row key={`${item.batchId}:${item.studentId}`} item={item} mayEnter={mayEnter} last={last} typed={typed[item.studentId]} onType={(text) => onType(item.studentId, text)} />
          ))}
        </ul>
      )}
      {asking?.what === "passed" && <PassOutDialog students={asking.c.going} held={asking.c.held} whole onClose={() => setAsking(null)} />}
      {asking?.what === "stay" && <StayDialog students={stayersOf(asking.c)} className={className} onClose={() => setAsking(null)} />}
      {asking?.what === "promote" && <PromoteClassDialog c={asking.c} toId={goes} onClose={() => setAsking(null)} />}
    </div>
  );
}

/** A whole class goes up (`c`: as it was when the button was pressed), except those who are held back, unless they are taken along. */
function PromoteClassDialog({ c, toId, onClose }: { c: WaitingClass; toId: string; onClose: () => void }) {
  const { push } = useToast();
  const [promote] = usePromoteClassMutation();
  const { classId, className, going, held, choices } = c;
  const [taken, setTaken] = useState(false);
  const students = taken ? [...going, ...held] : going;
  const usualName = choices.find((x) => x.classId === toId)?.className ?? c.nextName;
  const to = whereTo(students.map((x) => ({ to: x.planned ? (x.nextClassName ?? "") : usualName })));
  return (
    <ConfirmModal
      title={`Promote all of ${className}?`}
      confirmLabel={students.length > 0 ? `Promote ${plural(students.length, "student")}` : "Promote"}
      icon={CheckCheck}
      tone="primary"
      problem={students.length === 0 ? "Everyone here is held back. Tick the box to promote them too, or decide about them one by one." : null}
      onClose={onClose}
      onConfirm={async () => {
        const res = await promote({ classId, ...(toId ? { toClassId: toId } : {}), ...(taken ? { withHeld: true } : {}) }).unwrap();
        push("success", res.message ?? "Promoted");
      }}
    >
      {students.length > 0 && (
        <p>
          <strong className="text-foreground">{plural(students.length, "student")}</strong> from {className} will move to {to} now.
        </p>
      )}
      <HeldBox held={held} taken={taken} onTake={setTaken} />
      {going.length > 0 && <p>If someone didn't pass, close this and press Stay for them first.</p>}
    </ConfirmModal>
  );
}

/** Those who are held back stay in the class for this year: said once for all of them, kept one by one. */
function StayDialog({ students, className, onClose }: { students: PendingResult[]; className: string; onClose: () => void }) {
  const { push } = useToast();
  const [resolve] = useResolveResultMutation();
  return (
    <ConfirmModal
      title={`Keep ${plural(students.length, "student")} in ${className}?`}
      confirmLabel="Keep them"
      icon={CheckCheck}
      tone="primary"
      onClose={onClose}
      onConfirm={async () => {
        for (const { batchId, studentId } of students) {
          try {
            await resolve({ batchId, studentId, passed: false }).unwrap();
          } catch (err) {
            // Somebody else has decided about this one meanwhile.
            if (!["RESULT_ALREADY_IN", "STUDENT_NOT_IN_PROMOTION"].includes(getApiError(err)?.code ?? "")) throw err;
          }
        }
        push("success", `${plural(students.length, "student")} will stay in ${className}`);
      }}
    >
      <ul className="max-h-56 space-y-1 overflow-y-auto text-foreground">
        {students.map((x) => (
          <li key={x.studentId}>
            {x.name}: {heldWords(x)}
          </li>
        ))}
      </ul>
      <p>They'll stay in {className} this year. You can undo this on the same page.</p>
    </ConfirmModal>
  );
}

/** One student who waits. Whoever sees the page may type a percent (Check results keeps it); who may promote decides about them here. */
function Row({ item, mayEnter, last, typed, onType }: { item: PendingResult; mayEnter: boolean; last: boolean; typed: string | undefined; onType: (text: string | undefined) => void }) {
  const { push } = useToast();
  const [resolve, { isLoading }] = useResolveResultMutation();
  const [classId, setClassId] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const choices = item.choices ?? [];
  // The class chosen, else the one suggested ("" while one has to be chosen); said to the server only where there is a choice.
  const goes = choices.length > 0 ? classId || (item.nextClassId ?? "") : "";
  const up = last ? "Passed" : "Promote";
  const percent = percentIn(typed) ?? undefined;
  const why = heldWords(item) ?? ((item.failed ?? []).length > 0 ? `Failed in ${item.failed!.join(", ")}` : null);

  async function enter(passed: boolean) {
    setProblem(null);
    try {
      const res = await resolve({ batchId: item.batchId, studentId: item.studentId, passed, ...(percent === undefined ? {} : { percent }), ...(passed && goes ? { classId: goes } : {}) }).unwrap();
      onType(undefined);
      push("success", res.message ?? "Saved");
    } catch (err) {
      setProblem(problemOf(err));
    }
  }

  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5 text-sm">
      <div className="min-w-40 flex-1">
        <span className="block font-semibold text-foreground">{item.name}<StudentTags id={item.studentId} /></span>
        <span className="block font-mono text-xs text-foreground-muted">{item.admissionNumber}</span>
        {why && <span className="block text-xs font-semibold text-warning">{why}</span>}
        {item.incomplete && <span className="block text-xs font-semibold text-warning">Marks incomplete</span>}
      </div>
      <span className="font-semibold text-foreground-muted">{sectionedName(item.className, item.sectionName, item.sectionCount)}</span>
      <Input type="number" min={0} max={100} aria-label={`${item.name}: percent`} placeholder="%" value={typed ?? (item.percent === null ? "" : String(item.percent))} onChange={(e) => onType(e.target.value)} className="w-20" />
      {mayEnter && (
        <div className="flex flex-wrap items-center gap-2">
          {choices.length > 0 && (
            <div className="w-52">
              <Select id={`moves-to-${item.studentId}`} aria-label={`${item.name}: moves to`} value={goes} placeholder="Moves to…" options={choicesOf(choices)} onChange={setClassId} />
            </div>
          )}
          <Button size="sm" aria-label={`${item.name}: ${up}`} disabled={isLoading || !!item.blocked || (choices.length > 0 && !goes)} onClick={() => (last ? setAsking(true) : void enter(true))}>
            {up}
          </Button>
          <Button size="sm" variant="outline" aria-label={`${item.name}: Stay`} disabled={isLoading} onClick={() => void enter(false)}>
            Stay
          </Button>
          {/* They were to leave: that is done on the student's own page, with the fees and the reason. */}
          {item.held === "leave" && (
            <Link to={`/school/students/${item.studentId}`} className={quietButtonClass} aria-label={`${item.name}: open their page`}>
              Open their page
            </Link>
          )}
        </div>
      )}
      {asking && <PassOutDialog students={[item]} whole={false} percent={percent} onClose={() => setAsking(false)} />}
      {problem && (
        <p role="alert" className="w-full text-sm text-danger">
          {problem}
        </p>
      )}
    </li>
  );
}
