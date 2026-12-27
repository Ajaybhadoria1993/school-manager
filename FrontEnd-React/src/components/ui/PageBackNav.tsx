import { Fragment, useContext } from "react";
import { createPortal } from "react-dom";
import { Link, useLocation, useNavigate } from "react-router";
import { ArrowLeft, ChevronRight, House } from "lucide-react";
import { cn } from "../../utils/helpers";
import { TrailContext } from "../layout/trailContext";

/** One step of the trail: a link (`to`), an in-page step (`onClick`, for a screen that is not an address of its own), or plain text. */
export interface Crumb {
  label: string;
  to?: string;
  onClick?: () => void;
}

/**
 * The app's one "go back" and where the page sits ("Students > Add student"). In the signed-in app it is drawn in the strip under the top bar
 * (layout/TrailBar.tsx), wherever the page writes it; on its own (a test) it stands where it is written. The arrow goes
 * to `onBack` when given (an edit form that is not an address of its own, or a page that asks before leaving), else to an in-page
 * crumb before the last; else **back to the screen the person came from** (2026-11-28, the owner: "jis screen se andar aaya hu wahi
 * chahiye, har jagah"); only a page opened straight from its address (nothing of the app before it) goes to the crumb before the last.
 * Every crumb but the last is a way back too; the last is this page.
 */
export function PageBackNav({ crumbs, onBack, className }: { crumbs: Crumb[]; onBack?: () => void; className?: string }) {
  const trail = useContext(TrailContext);
  if (trail?.slot) return createPortal(<TrailView crumbs={crumbs} onBack={onBack} place={trail.place} tab={trail.tab} />, trail.slot);
  return <TrailView crumbs={crumbs} onBack={onBack} className={className} />;
}

const HOME: Crumb = { label: "Dashboard", to: "/dashboard" };
const isHome = (crumb: Crumb | undefined) => crumb?.to === HOME.to;

/**
 * The trail as it is drawn. `place` is given by the strip: Dashboard then comes first on every page, followed by the menu's heading and row the
 * page is under, and the open `tab` last. On a phone the headings give way, so that the page's own name has room.
 */
export function TrailView({ crumbs, onBack, place, tab = null, className }: { crumbs: Crumb[]; onBack?: () => void; place?: string[]; tab?: string | null; className?: string }) {
  const navigate = useNavigate();
  // React Router names the first page of the tab "default": anything else was reached inside the app, so one step back stays in it.
  const cameFromApp = useLocation().key !== "default";
  const inStrip = place !== undefined;
  const own = inStrip && !isHome(crumbs[0]) ? [HOME, ...crumbs] : crumbs;
  const previous = own.length > 1 ? own[own.length - 2] : undefined;
  const back = () => {
    if (onBack) onBack();
    else if (previous?.onClick) previous.onClick();
    else if (cameFromApp || !previous?.to) navigate(-1);
    else navigate(previous.to);
  };
  const toWhere = onBack || previous?.onClick || !cameFromApp ? `Back to ${previous?.label ?? "the previous page"}` : "Back";

  // Nothing is said twice: not a heading the page names itself, nor a tab called like the page.
  const names = own.map((crumb) => crumb.label);
  const steps: (Crumb & { heading?: boolean })[] = inStrip
    ? [
        own[0],
        ...place.filter((label) => !names.includes(label)).map((label) => ({ label, heading: true })),
        ...own.slice(1),
        ...(tab && tab !== names[names.length - 1] ? [{ label: tab }] : []),
      ]
    : own;
  const crumbLink =
    "min-w-0 truncate rounded-md font-medium text-foreground-muted underline-offset-4 transition-colors hover:text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30";

  return (
    <div className={cn("flex min-w-0 items-center gap-2.5 sm:gap-3", inStrip && "h-11", className)}>
      <button
        type="button"
        onClick={back}
        aria-label={toWhere}
        title={toWhere}
        className={cn(
          "group/back inline-flex h-8 shrink-0 cursor-pointer items-center justify-center gap-1.5 border border-border bg-surface text-sm font-semibold text-foreground-muted transition-colors hover:border-primary/50 hover:bg-primary-soft hover:text-primary-deep focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20",
          inStrip ? "rounded-lg px-2 sm:pl-2 sm:pr-3" : "w-8 rounded-full shadow-sm"
        )}
      >
        <ArrowLeft className="size-4 transition-transform duration-200 group-hover/back:-translate-x-0.5" aria-hidden />
        {inStrip && (
          <span aria-hidden className="max-sm:hidden">
            Back
          </span>
        )}
      </button>
      {inStrip && <span aria-hidden className="h-5 w-px shrink-0 bg-border" />}
      <nav aria-label="Breadcrumb" className={cn("flex min-w-0 items-center gap-1.5 text-xs text-foreground-muted sm:text-sm", inStrip ? "flex-1 overflow-hidden py-1" : "flex-wrap sm:gap-2")}>
        {steps.map((crumb, index) => {
          const last = index === steps.length - 1;
          const home = inStrip && index === 0;
          return (
            <Fragment key={`${crumb.label}-${index}`}>
              {index > 0 && <ChevronRight className={cn("size-3.5 shrink-0 opacity-50", crumb.heading && "max-sm:hidden")} aria-hidden />}
              {last && !home ? (
                <span
                  aria-current="page"
                  title={inStrip ? crumb.label : undefined}
                  className={cn("truncate font-semibold text-primary-deep", inStrip && "fade-in min-w-16 rounded-lg bg-primary-soft px-2.5 py-1 text-center")}
                >
                  {crumb.label}
                </span>
              ) : crumb.to ? (
                <Link to={crumb.to} title={home ? crumb.label : undefined} className={cn(crumbLink, home && "inline-flex shrink-0 items-center gap-1.5")}>
                  {home && <House className="size-4 shrink-0" aria-hidden />}
                  <span className={cn(home && "max-md:sr-only")}>{crumb.label}</span>
                </Link>
              ) : crumb.onClick ? (
                <button type="button" onClick={crumb.onClick} className={cn(crumbLink, "cursor-pointer")}>
                  {crumb.label}
                </button>
              ) : (
                <span className={cn("min-w-0 truncate font-medium", crumb.heading ? "max-sm:hidden" : "text-foreground")}>{crumb.label}</span>
              )}
            </Fragment>
          );
        })}
      </nav>
    </div>
  );
}
