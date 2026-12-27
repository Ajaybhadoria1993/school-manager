import { Link } from "react-router";
import { ChevronRight, Phone } from "lucide-react";
import { TONES } from "../../constants/tones";
import { cn } from "../../utils/helpers";
import { avatarTone, formatMobile } from "../../utils/students";
import type { Teacher } from "../../types";
import { LoginStatusBadge } from "../logins/LoginStatusBadge";
import { PersonFace } from "./AdultAvatar";
import { Badge } from "../ui/Badge";

/**
 * One teacher as a coloured card (the Grid of the Teacher list, 2026-12-26, owner: "teacher m bhi grid view rkho jese student m"), drawn
 * like a student's card: initials, name and designation, the class they are class teacher of and their classes as chips, and the mobile.
 * The whole card opens the teacher's page, with the list to come back to.
 */
export function TeacherCard({ teacher: t, index, state }: { teacher: Teacher; index: number; state: unknown }) {
  const tone = TONES[avatarTone(t.id)];
  // Their classes this year, without the one they are class teacher of (shown first, in its own chip), at most three and "+n".
  const classes = [...new Set(t.assignments.map((a) => a.label))].filter((label) => !t.classTeacherOf.includes(label));
  const more = classes.length - 3;

  return (
    <li className="stagger-item" style={{ "--i": Math.min(index, 8) } as React.CSSProperties}>
      <Link
        to={`/teachers/${t.id}`}
        state={state}
        aria-label={[t.name, t.designation].filter(Boolean).join(", ")}
        className="group relative block h-full overflow-hidden rounded-2xl border border-border bg-surface p-4 shadow-card transition-all duration-300 hover:-translate-y-1 hover:border-transparent hover:shadow-float focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20 sm:p-5"
      >
        <div aria-hidden className={cn("absolute -right-10 -top-10 size-36 rounded-full bg-gradient-to-br to-transparent blur-2xl transition-transform duration-500 group-hover:scale-150", tone.glow)} />
        <div aria-hidden className={cn("pointer-events-none absolute inset-0 bg-gradient-to-br to-transparent opacity-0 transition-opacity duration-300 group-hover:opacity-100", tone.glow)} />

        <div className="relative flex items-start gap-3.5">
          <PersonFace gender={t.gender} photo={t.photo} name={t.name} size="lg" className={cn("transition-transform duration-300 group-hover:scale-105", !t.isActive && "opacity-60 grayscale")} />
          <div className="min-w-0 flex-1">
            <h3 className="text-section-heading truncate">{t.name}</h3>
            <p className="truncate text-xs font-semibold text-foreground-muted">{t.designation ?? "Teacher"}</p>
            {!t.isActive && (
              <Badge tone="neutral" className="mt-1 gap-1.5">
                <span aria-hidden className="size-1.5 rounded-full bg-current" />
                Left
              </Badge>
            )}
            {t.isActive && t.login?.pending && (
              <span className="mt-1 block">
                <LoginStatusBadge login={t.login} long />
              </span>
            )}
          </div>
          <ChevronRight className="mt-1 size-4 shrink-0 text-foreground-muted/60 transition-transform group-hover:translate-x-0.5" aria-hidden />
        </div>

        {(t.classTeacherOf.length > 0 || classes.length > 0) && (
          <div className="relative mt-4 flex flex-wrap items-center gap-1.5">
            {t.classTeacherOf.map((label) => (
              <span key={label} className={cn("rounded-lg px-2.5 py-1 text-xs font-bold ring-1 ring-inset", tone.chip)}>
                Class teacher · {label}
              </span>
            ))}
            {classes.slice(0, 3).map((label) => (
              <span key={label} className="rounded-lg bg-surface-muted px-2.5 py-1 text-xs font-semibold text-foreground-muted ring-1 ring-inset ring-border">
                {label}
              </span>
            ))}
            {more > 0 && <span className="rounded-lg bg-surface-muted px-2.5 py-1 text-xs font-semibold text-foreground-muted ring-1 ring-inset ring-border">+{more}</span>}
          </div>
        )}

        {t.mobile && (
          <p className="relative mt-3 flex min-w-0 items-center gap-1.5 border-t border-border pt-3 text-xs font-semibold text-foreground">
            <Phone className="size-3.5 shrink-0 text-foreground-muted" aria-hidden />
            {formatMobile(t.mobile)}
          </p>
        )}
      </Link>
    </li>
  );
}
