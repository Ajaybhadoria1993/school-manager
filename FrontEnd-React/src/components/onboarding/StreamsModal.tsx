import { useState } from "react";
import { Check, GraduationCap, Plus, X } from "lucide-react";
import { MAX_SENIOR_STREAMS, MAX_STREAM_NAME, SENIOR_STREAMS, STREAM_SUBJECTS } from "../../constants/schoolOptions";
import { cleanStreamName, streamProblem } from "../../utils/mediumPlans";
import { cn } from "../../utils/helpers";
import { AppModal } from "../ui/AppModal";
import { Button } from "../ui/Button";
import { Input } from "../ui/Input";

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

function Chip({ on, onClick, disabled, check = true, children }: { on: boolean; onClick: () => void; disabled?: boolean; check?: boolean; children: string }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-semibold transition-all active:scale-95 disabled:cursor-not-allowed disabled:opacity-35",
        on ? "border-primary bg-primary text-primary-foreground" : "border-border bg-surface text-foreground hover:border-primary/50 hover:bg-primary-soft"
      )}
    >
      {on && check && <Check className="size-3.5" aria-hidden />}
      {children}
    </button>
  );
}

const GroupTitle = ({ children }: { children: React.ReactNode }) => <p className="mb-1.5 text-sm font-semibold text-foreground">{children}</p>;

/**
 * Which streams a medium runs in Class 11 and 12. A school can have any mix, so there are two ways to add one:
 * - tick a stream on its own (Science, Commerce...);
 * - make a combination: a stream and the subjects with it ("Commerce + Computer", "Science + Maths"). The name is put together in the box
 *   and can be changed there, or any name at all typed ("PCM", "Commerce + Eco").
 * Each one chosen becomes its own class ("Class 11 Commerce + Computer"). Nothing changes until Done; at least one has to be chosen.
 */
export function StreamsModal({ medium, selected, onDone, onClose }: { medium: string; selected: string[]; onDone: (streams: string[]) => void; onClose: () => void }) {
  const [picked, setPicked] = useState<string[]>(selected);
  // The combination being made: its stream, its subjects, and the name in the box (put together from the two, or typed).
  const [main, setMain] = useState("");
  const [subjects, setSubjects] = useState<string[]>([]);
  const [name, setName] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const has = (stream: string) => picked.some((p) => same(p, stream));

  function toggle(stream: string) {
    if (has(stream)) {
      setProblem(null);
      setPicked(picked.filter((p) => !same(p, stream)));
      return;
    }
    const why = streamProblem(stream, picked);
    setProblem(why);
    if (!why) setPicked([...picked, stream]);
  }

  function compose(nextMain: string, nextSubjects: string[]) {
    // A subject that is the stream itself is not said twice ("Maths + Maths").
    const kept = nextSubjects.filter((s) => !same(s, nextMain));
    setMain(nextMain);
    setSubjects(kept);
    setName([nextMain, ...kept].filter(Boolean).join(" + "));
    setProblem(null);
  }

  /** The list with the name in the box added; null (with the reason shown) when it cannot be added. */
  function withName(): string[] | null {
    const why = streamProblem(name, picked);
    setProblem(why);
    if (why) return null;
    return [...picked, cleanStreamName(name)];
  }

  function add() {
    const next = withName();
    if (!next) return;
    setPicked(next);
    compose("", []);
  }

  function done() {
    // A name in the box but not added yet is meant too (one that is chosen already is simply that one).
    const next = name.trim() && !has(cleanStreamName(name)) ? withName() : picked;
    if (!next) return;
    if (next.length === 0) {
      setProblem("Choose at least one stream.");
      return;
    }
    onDone(next);
  }

  return (
    <AppModal
      title="Streams of Class 11 and 12"
      icon={GraduationCap}
      size="lg"
      // Wide on a laptop, so the chips take fewer rows and the Name box with Add is in sight without scrolling.
      wide
      onClose={onClose}
      footer={
        <>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="button" onClick={done}>
            <Check className="size-4" aria-hidden />
            Done
          </Button>
        </>
      }
    >
      <p className="text-sm text-foreground-muted">Which streams does {medium} run? Tick a stream, or make a combination. Each one becomes its own class.</p>

      {picked.length > 0 && (
        <div>
          <GroupTitle>
            Chosen ({picked.length} of {MAX_SENIOR_STREAMS})
          </GroupTitle>
          <ul aria-label="Chosen streams" className="flex flex-wrap gap-2">
            {picked.map((stream) => (
              <li key={stream}>
                <button
                  type="button"
                  aria-label={`Remove ${stream}`}
                  onClick={() => toggle(stream)}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-primary/30 bg-primary-soft px-3 py-1.5 text-sm font-semibold text-primary transition-colors hover:border-danger/40 hover:bg-danger-soft hover:text-danger"
                >
                  {stream}
                  <X className="size-3.5" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div>
        <GroupTitle>Streams</GroupTitle>
        <div role="group" aria-label="Streams" className="flex flex-wrap gap-2">
          {SENIOR_STREAMS.map((stream) => (
            <Chip key={stream} on={has(stream)} onClick={() => toggle(stream)}>
              {stream}
            </Chip>
          ))}
        </div>
      </div>

      <div className="space-y-3 rounded-2xl border border-border bg-surface-muted/50 p-3.5">
        <p className="text-sm font-bold text-foreground">Make a combination</p>
        <div>
          <p className="mb-1.5 text-xs font-semibold text-foreground-secondary">1. Stream</p>
          <div role="group" aria-label="Combination stream" className="flex flex-wrap gap-1.5">
            {SENIOR_STREAMS.map((stream) => (
              <Chip key={stream} on={main === stream} check={false} onClick={() => compose(main === stream ? "" : stream, subjects)}>
                {stream}
              </Chip>
            ))}
          </div>
        </div>
        <div>
          <p className="mb-1.5 text-xs font-semibold text-foreground-secondary">2. With subjects</p>
          <div role="group" aria-label="Combination subjects" className="flex flex-wrap gap-1.5">
            {STREAM_SUBJECTS.map((subject) => (
              <Chip
                key={subject}
                on={subjects.includes(subject)}
                disabled={same(subject, main)}
                onClick={() => compose(main, subjects.includes(subject) ? subjects.filter((s) => s !== subject) : [...subjects, subject])}
              >
                {subject}
              </Chip>
            ))}
          </div>
        </div>
        <div>
          <label htmlFor="stream-name" className="mb-1.5 block text-xs font-semibold text-foreground-secondary">
            3. Name (change it, or type any other stream)
          </label>
          <div className="flex items-center gap-2">
            <Input
              id="stream-name"
              className="h-10 flex-1 bg-surface"
              value={name}
              maxLength={MAX_STREAM_NAME + 20}
              placeholder="For example Commerce + Computer"
              aria-invalid={!!problem}
              onChange={(e) => {
                setName(e.target.value);
                if (problem) setProblem(null);
              }}
              onKeyDown={(e) => {
                if (e.key !== "Enter") return;
                e.preventDefault();
                add();
              }}
            />
            <Button type="button" onClick={add} aria-label="Add stream">
              <Plus className="size-4" aria-hidden />
              Add
            </Button>
          </div>
        </div>
      </div>

      {problem && (
        <p role="alert" className="text-sm font-medium text-danger">
          {problem}
        </p>
      )}
    </AppModal>
  );
}
