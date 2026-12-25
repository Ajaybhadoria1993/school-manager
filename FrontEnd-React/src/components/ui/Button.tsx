import { ButtonHTMLAttributes, forwardRef } from "react";
import { Loader2 } from "lucide-react";
import { cn } from "../../utils/helpers";

type Variant = "primary" | "secondary" | "outline" | "ghost" | "danger" | "accent";
type Size = "sm" | "md" | "lg";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
}

const variantClasses: Record<Variant, string> = {
  primary:
    "bg-primary text-primary-foreground shadow-[var(--primary-shadow)] hover:bg-primary-hover hover:shadow-[var(--primary-shadow-hover)]",
  secondary: "bg-primary-soft text-primary-deep hover:bg-primary-soft/80",
  outline: "border border-border bg-surface text-foreground shadow-sm hover:bg-background hover:border-primary/30",
  // Never bare text (2026-12-24, owner): the quiet button still has its border and background, so it reads as a button.
  ghost: "border border-border bg-surface text-foreground shadow-sm hover:border-primary/30 hover:bg-surface-muted",
  danger: "bg-[#dc2626] text-white shadow-sm hover:bg-danger",
  // The one main action of a page, in the orange of the reference pictures (2026-11-22): Save attendance, Collect fee.
  accent: "bg-orange text-white shadow-[0_4px_10px_-2px_rgb(245_158_11/0.45)] hover:bg-orange-hover",
};

// 40px is the desktop height, 44px (lg) is for touch-first screens such as sign-in.
const sizeClasses: Record<Size, string> = {
  sm: "h-9 px-3.5 text-sm gap-1.5",
  md: "h-10 px-4 text-sm gap-2",
  lg: "h-11 px-5 text-sm gap-2",
};

/** A small action that is not a Button element's job (inside a sentence's row, a table's corner): still bordered, so it is seen as a button (2026-12-24, owner). */
export const quietButtonClass =
  "inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-xs font-semibold text-primary-deep shadow-sm transition-colors hover:border-primary/30 hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20 disabled:pointer-events-none disabled:opacity-50";

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = "primary", size = "md", loading, disabled, children, ...props }, ref) => {
    return (
      <button
        ref={ref}
        disabled={disabled || loading}
        className={cn(
          "inline-flex cursor-pointer items-center justify-center rounded-lg font-semibold transition-all duration-150 active:scale-[0.99] disabled:pointer-events-none disabled:opacity-50 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20",
          variantClasses[variant],
          sizeClasses[size],
          className
        )}
        {...props}
      >
        {loading && <Loader2 className="size-4 animate-spin" />}
        {children}
      </button>
    );
  }
);
Button.displayName = "Button";
