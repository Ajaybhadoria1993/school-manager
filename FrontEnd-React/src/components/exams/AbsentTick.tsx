import { absentAsk } from "../../utils/absentAsk";
import { useAsk } from "../ui/useAsk";

interface Props {
  name: string;
  absent: boolean;
  disabled?: boolean;
  /** The word beside the box; left out where the column's heading says it. */
  text?: string;
  /** The names of the lines of a split paper: the box is for all of them. */
  lines?: { name: string }[];
  onChange: (absent: boolean) => void;
}

/** A child's Absent box on a marks sheet: ticking and unticking both ask first. */
export function AbsentTick({ name, absent, disabled = false, text, lines = [], onChange }: Props) {
  const sure = useAsk();
  const where = lines.length > 0 ? lines.map((l) => l.name).join(" and ") : undefined;
  const box = (
    <input
      type="checkbox"
      aria-label={`${name} was absent`}
      className="size-4 accent-primary"
      disabled={disabled}
      checked={absent}
      onChange={(e) => {
        const next = e.target.checked;
        sure.ask(absentAsk(name, next, where), () => onChange(next));
      }}
    />
  );
  return (
    <>
      {text ? (
        <label className="flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-foreground-muted">
          {box}
          {text}
        </label>
      ) : (
        box
      )}
      {sure.dialog}
    </>
  );
}
