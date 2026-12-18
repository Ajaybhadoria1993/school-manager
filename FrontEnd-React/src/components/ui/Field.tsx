import { useContext } from "react";
import { cn } from "../../utils/helpers";
import { FieldHighlight } from "./fieldHighlight";
import { Label } from "./Input";

/** A row "Fill in" points at: only its own box is tinted (a light amber border and fill), nothing around it. "!": see Input's border note. */
const POINTED_AT =
  "[&_input]:border-warning/60! [&_input]:bg-warning-soft [&_button[aria-haspopup]]:border-warning/60! [&_button[aria-haspopup]]:bg-warning-soft";

/**
 * A labelled form row: the label is tied to the control by `htmlFor`, the hint explains what to type,
 * and the error (when there is one) replaces the hint and is announced to screen readers.
 * Rows are required unless marked `optional`, and a required row shows the red star.
 */
export function Field({
  id,
  label,
  hint,
  error,
  optional,
  quiet,
  hideLabel,
  className,
  children,
}: {
  id: string;
  label: string;
  hint?: React.ReactNode;
  error?: string;
  optional?: boolean;
  /** Neither the star nor "(optional)": for a group that says once, in its heading, that all of it is optional. */
  quiet?: boolean;
  /** The label is there for a screen reader only: the words are in the box (a placeholder), like the sign-in page's. */
  hideLabel?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  const pointedAt = useContext(FieldHighlight).has(id);
  return (
    <div
      className={cn(className, pointedAt && POINTED_AT)}
      data-fill-in={pointedAt ? "true" : undefined}
    >
      <Label id={`${id}-label`} htmlFor={id} className={hideLabel ? "sr-only" : undefined}>
        {label}
        {quiet ? null : optional ? (
          <span className="ml-1 font-normal text-foreground-muted">(optional)</span>
        ) : (
          <span className="ml-0.5 text-danger" aria-hidden>
            *
          </span>
        )}
      </Label>
      {children}
      {error ? (
        <p id={`${id}-error`} role="alert" className="mt-1.5 text-xs font-medium text-danger">
          {error}
        </p>
      ) : hint ? (
        <p className={cn("mt-1.5 text-xs text-foreground-muted")}>{hint}</p>
      ) : null}
    </div>
  );
}
