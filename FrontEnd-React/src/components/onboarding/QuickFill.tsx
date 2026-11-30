import { useId, useState } from "react";
import { Check, ChevronDown, DoorOpen, Layers, Users, Zap } from "lucide-react";
import { useDismiss } from "../../hooks/useDismiss";
import { MAX_ROOM, MAX_SEATS, MAX_SEAT_DIGITS, MAX_SECTIONS, roomDigits } from "../../utils/mediumPlans";
import { cn } from "../../utils/helpers";
import { Button } from "../ui/Button";
import { Input } from "../ui/Input";

export interface QuickFillValues {
  sections: number;
  seats: number;
  firstRoom?: string;
}

const whole = (text: string) => (/^\d+$/.test(text.trim()) ? Number(text) : NaN);

/**
 * "Quick Fill: apply the same settings to all": one small window for the sections ("No section" or 2 to 4), the seats and, if wanted, the
 * first room number (the others count up from it, one for each class). Nothing changes until Apply is pressed; what the
 * classes had before is replaced for the boxes that are filled in.
 */
export function QuickFill({ medium, onApply, className }: { medium: string; onApply: (values: QuickFillValues) => void; className?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useDismiss(open, () => setOpen(false));
  const sectionsId = useId();
  const [sections, setSections] = useState(1);
  const [seats, setSeats] = useState("40");
  const [firstRoom, setFirstRoom] = useState("");
  const [problem, setProblem] = useState<Record<string, string>>({});

  function apply() {
    const next: Record<string, string> = {};
    const n = whole(seats);
    if (Number.isNaN(n) || n < 1 || n > MAX_SEATS) next.seats = `Enter 1 to ${MAX_SEATS}.`;
    setProblem(next);
    if (Object.keys(next).length > 0) return;
    onApply({ sections, seats: n, ...(firstRoom ? { firstRoom } : {}) });
    setOpen(false);
  }

  return (
    <div ref={ref} className={cn("relative", className)}>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`Quick Fill for ${medium}`}
        onClick={() => setOpen((o) => !o)}
        className="flex h-12 cursor-pointer items-center gap-2.5 rounded-xl border border-white bg-white px-3.5 text-left shadow-card transition-all hover:shadow-raised focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20"
      >
        <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary">
          <Zap className="size-4" aria-hidden />
        </span>
        <span className="leading-tight">
          <span className="block text-sm font-semibold text-foreground">Quick Fill</span>
          <span className="block text-[11px] text-foreground-muted">Apply same settings to all</span>
        </span>
        <ChevronDown className={cn("ml-1 size-4 shrink-0 text-foreground-muted transition-transform", open && "rotate-180")} aria-hidden />
      </button>

      {open && (
        <div role="dialog" aria-label={`Quick Fill for ${medium}`} className="fade-in absolute right-0 top-14 z-20 w-72 space-y-3 rounded-2xl border border-border bg-surface p-4 shadow-float">
          <p className="text-sm font-semibold text-foreground">Same for every class</p>
          {/* Buttons, not a drop-down: a drop-down's list is drawn outside this window, and picking from it would close the window. */}
          <div>
            <p id={sectionsId} className="mb-1 flex items-center gap-1.5 text-xs font-medium text-foreground-secondary">
              <Layers className="size-3.5 text-foreground-muted" aria-hidden />
              Sections
            </p>
            <div role="radiogroup" aria-labelledby={sectionsId} className="flex gap-1.5">
              {Array.from({ length: MAX_SECTIONS }, (_, i) => i + 1).map((n) => (
                <button
                  key={n}
                  type="button"
                  role="radio"
                  aria-checked={sections === n}
                  onClick={() => setSections(n)}
                  className={cn(
                    "h-9 cursor-pointer rounded-lg border px-2.5 text-xs font-semibold transition-colors",
                    n === 1 ? "flex-[2]" : "flex-1",
                    sections === n ? "border-transparent bg-primary text-primary-foreground" : "border-border bg-white text-foreground hover:border-primary/50"
                  )}
                >
                  {n === 1 ? "No section" : n}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label htmlFor={`qf-seats-${medium}`} className="mb-1 flex items-center gap-1.5 text-xs font-medium text-foreground-secondary">
              <Users className="size-3.5 text-foreground-muted" aria-hidden />
              {sections > 1 ? "Seats in each section" : "Seats"}
            </label>
            <Input id={`qf-seats-${medium}`} inputMode="numeric" value={seats} maxLength={MAX_SEAT_DIGITS} aria-invalid={!!problem.seats} onChange={(e) => setSeats(e.target.value.replace(/\D/g, "").slice(0, MAX_SEAT_DIGITS))} />
            {problem.seats && <p className="mt-1 text-xs font-medium text-danger">{problem.seats}</p>}
          </div>
          <div>
            <label htmlFor={`qf-room-${medium}`} className="mb-1 flex items-center gap-1.5 text-xs font-medium text-foreground-secondary">
              <DoorOpen className="size-3.5 text-foreground-muted" aria-hidden />
              First room number <span className="font-normal text-foreground-muted">(optional)</span>
            </label>
            <Input id={`qf-room-${medium}`} inputMode="numeric" value={firstRoom} maxLength={MAX_ROOM} placeholder="101: the next classes get 102, 103..." onChange={(e) => setFirstRoom(roomDigits(e.target.value))} />
          </div>
          <Button type="button" className="w-full" onClick={apply}>
            <Check className="size-4" aria-hidden />
            Apply to all classes
          </Button>
        </div>
      )}
    </div>
  );
}
