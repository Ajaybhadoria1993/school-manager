import { useMemo, useState } from "react";
import { Link, useLocation } from "react-router";
import { ChevronDown, ChevronsLeft, ChevronsRight, X } from "lucide-react";
import { cn } from "../../utils/helpers";
import { isPathOff, useFeaturesOff } from "../../features/featureFlags";
import { useAuth } from "../../hooks/useAuth";
import { useSidebarCollapsed } from "../../hooks/useSidebarCollapsed";
import { useHasBus } from "../../hooks/useHasBus";
import { useLeaveCounts } from "../../hooks/useLeaveCounts";
import { useReadOnlyYear } from "../../hooks/useReadOnlyYear";
import { BrandMark } from "../brand/BrandMark";
import { NAV_ITEMS, SUBMENUS, activeNavItem, groupLabel, navVisible, pathForMenu, type NavItem } from "./nav-config";
import { MenuSearch } from "./MenuSearch";
import { searchablePages } from "./search-pages";
import { usePending } from "../../hooks/usePending";
import { useThemeScope } from "../../theme/themeScopeContext";

/**
 * The light menu. On a laptop it can fold down to icons (remembered on this device); on a phone it slides in as a drawer.
 * Items are grouped under small headings (`NavItem.group`), and planned modules carry a "Soon" tag. Pages with a `submenu` are nested
 * under a row of their own (Timetable, Attendance...) that opens them when clicked, and is already open on one of its pages.
 * Under the logo stands a search of every page the person may open (MenuSearch); a folded menu shows its glass and unfolds for it.
 */
export function Sidebar({
  mobileOpen,
  onClose: closeDrawer,
  onReach = () => undefined,
}: {
  mobileOpen: boolean;
  onClose: () => void;
  /** Brings the menu in on a narrow screen (its search was asked for by the keyboard). */
  onReach?: () => void;
}) {
  const location = useLocation();
  const { user, tenant } = useAuth();
  const { pending, roleChanges, health } = usePending();
  const { waiting: leaves } = useLeaveCounts();
  const waiting = { schools: pending, roleChanges, health, leaves };
  const [folded, setFolded] = useSidebarCollapsed();
  // A look other than Classic has a deep menu (index.css, .app-sidebar): the wordmark is the one for dark backgrounds.
  const deepMenu = useThemeScope() !== "classic";

  const hasBus = useHasBus(user);
  const featuresOff = useFeaturesOff();
  const items = user ? NAV_ITEMS.filter((item) => !item.inAccountMenu && navVisible(item, user, { hasBus })) : [];
  const current = activeNavItem(pathForMenu(location), items);
  const readOnly = useReadOnlyYear();
  const pages = useMemo(() => (user ? searchablePages(user, { hasBus, readOnly }) : []), [user, hasBus, readOnly]);
  const [searching, setSearching] = useState(false);
  const onClose = () => {
    setSearching(false);
    closeDrawer();
  };
  // The search needs the menu's full width; closed, the menu folds back to how the person keeps it.
  const narrow = folded && !searching;

  // What the person opened or closed by hand; until then a submenu row is open exactly when one of its pages is showing.
  const [chosen, setChosen] = useState<Record<string, boolean>>({});
  // Arriving on a page of a closed row (a link on the dashboard, the back button) opens the row so the page is visible.
  const [seenHref, setSeenHref] = useState(current?.href);
  if (seenHref !== current?.href) {
    setSeenHref(current?.href);
    const row = current?.submenu;
    if (row) setChosen((c) => ({ ...c, [row]: true }));
  }

  if (!user) return null;
  const isSuperAdmin = user.role === "super_admin";

  // Group in the order the items appear.
  const groups: { name: string; items: typeof items }[] = [];
  for (const item of items) {
    const name = groupLabel(item.group, user.role);
    const last = groups[groups.length - 1];
    if (last && last.name === name) last.items.push(item);
    else groups.push({ name, items: [item] });
  }

  /** The rows of a group in order: a page, or a submenu row with the pages that sit next to each other under it. */
  const entriesOf = (groupItems: NavItem[]) => {
    const entries: ({ link: NavItem } | { sub: string; items: NavItem[] })[] = [];
    for (const item of groupItems) {
      const last = entries[entries.length - 1];
      if (!item.submenu) entries.push({ link: item });
      else if (last && "sub" in last && last.sub === item.submenu) last.items.push(item);
      else entries.push({ sub: item.submenu, items: [item] });
    }
    return entries;
  };

  /** One page of the menu. `nested` is a page under a submenu row (smaller, indented). */
  const renderLink = (item: NavItem, compact: boolean, nested = false) => {
    const active = item === current;
    const Icon = item.icon;
    const count = item.pendingBadge ? waiting[item.pendingBadge] : 0;
    return (
      <li key={item.href}>
        <Link
          to={item.href}
          onClick={onClose}
          aria-current={active ? "page" : undefined}
          aria-disabled={isPathOff(item.href, featuresOff) || undefined}
          tabIndex={isPathOff(item.href, featuresOff) ? -1 : undefined}
          title={compact ? (item.title ?? item.label) : undefined}
          className={cn(
            "group relative flex items-center gap-3 rounded-xl text-[15px] font-medium transition-all duration-200",
            nested && !compact ? "py-1.5 pl-2.5 pr-2" : "py-1.5",
            compact ? "justify-center px-1.5" : !nested && "px-2",
            active
              ? deepMenu
                ? // A deep menu (the reference pictures): a lighter band with an orange bar at its left.
                  "bg-white/15 text-white before:absolute before:bottom-1.5 before:left-0 before:top-1.5 before:w-[3px] before:rounded-full before:bg-orange"
                : "bg-primary text-primary-foreground shadow-sm"
              : "text-foreground-muted hover:bg-surface-muted hover:text-foreground",
          )}
        >
          <span
            className={cn(
              "relative flex shrink-0 items-center justify-center rounded-lg transition-all duration-200",
              nested && !compact ? "size-7" : "size-8",
              active
                ? deepMenu
                  ? "text-white"
                  : "bg-white/15 text-white"
                : deepMenu
                  ? "text-foreground-muted group-hover:text-foreground"
                  : "bg-surface-muted text-foreground-muted group-hover:scale-110 group-hover:bg-border group-hover:text-foreground",
            )}
          >
            <Icon className={nested && !compact ? "size-[15px]" : "size-[17px]"} aria-hidden />
            {compact && count > 0 && (
              <span
                aria-hidden
                className="absolute -right-0.5 -top-0.5 size-2.5 rounded-full bg-warning ring-2 ring-surface"
              />
            )}
          </span>
          {!compact && (
            <>
              <span className="min-w-0 flex-1 leading-tight transition-transform duration-200 group-hover:translate-x-0.5">
                {item.label}
              </span>
              {count > 0 && (
                <span
                  className={cn("inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 text-[11px] font-bold leading-none text-white", deepMenu ? "bg-orange" : "bg-warning")}
                  aria-label={`${count} waiting for approval`}
                >
                  {count}
                </span>
              )}
              {item.comingSoon && (
                <span className="rounded-full bg-surface-muted px-1.5 py-0.5 text-[10px] font-semibold text-foreground-muted">
                  Soon
                </span>
              )}
            </>
          )}
        </Link>
      </li>
    );
  };

  /**
   * A row that opens its own pages, one step further in: Attendance (Student, Teacher, Staff), Timetable (School timings, Class timetables)...
   * In the folded (icons only) menu there is no room for a row of its own: its pages are shown as plain icons.
   */
  const renderSub = (name: string, subItems: NavItem[], compact: boolean) => {
    if (compact) return subItems.map((item) => renderLink(item, true));
    const Icon = SUBMENUS[name].icon;
    const hasCurrent = subItems.includes(current as NavItem);
    const open = chosen[name] ?? hasCurrent;
    // Every page under the row is switched off: the row is greyed too. It still opens, so the school sees what it holds.
    const allOff = subItems.every((item) => isPathOff(item.href, featuresOff));
    const panelId = `fold-sub-${name.toLowerCase().replace(/\W+/g, "-")}`;
    return (
      <li key={name}>
        <button
          type="button"
          aria-expanded={open}
          data-feature-off={allOff ? name : undefined}
          aria-controls={panelId}
          onClick={() => setChosen((c) => ({ ...c, [name]: !open }))}
          className={cn(
            "group flex w-full items-center gap-3 rounded-xl px-2 py-1.5 text-[15px] font-medium transition-all duration-200",
            hasCurrent || open ? "bg-surface-muted text-foreground" : "text-foreground-muted hover:bg-surface-muted hover:text-foreground",
            allOff && "opacity-40 grayscale",
          )}
        >
          <span
            className={cn(
              "flex size-8 shrink-0 items-center justify-center rounded-lg transition-all duration-200",
              deepMenu
                ? hasCurrent
                  ? "text-white"
                  : "text-foreground-muted group-hover:text-foreground"
                : hasCurrent
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "bg-surface-muted text-foreground-muted group-hover:scale-110 group-hover:bg-border group-hover:text-foreground",
            )}
          >
            <Icon className="size-[17px]" aria-hidden />
          </span>
          <span className="min-w-0 flex-1 text-left leading-tight">{name}</span>
          <ChevronDown className={cn("size-4 text-foreground-muted transition-transform duration-300", open && "rotate-180")} aria-hidden />
        </button>
        {/* The grid-rows trick lets the list grow from zero height to its own height, which a plain height cannot animate. */}
        <div
          id={panelId}
          className={cn(
            "grid transition-[grid-template-rows,opacity,visibility] duration-300 ease-out",
            // "invisible" (visibility) switches at the end of the close, so the hidden pages cannot be tabbed to or read out.
            open ? "visible grid-rows-[1fr] opacity-100" : "invisible grid-rows-[0fr] opacity-0",
          )}
        >
          <ul inert={!open} className="ml-[1.1rem] mt-0.5 min-h-0 space-y-0.5 overflow-hidden border-l border-border pl-3">
            {subItems.map((item) => renderLink(item, false, true))}
          </ul>
        </div>
      </li>
    );
  };

  /** `compact` is the folded look; the phone drawer is never folded. */
  const render = (compact: boolean) => (
    <div className="flex h-full flex-col">
      <div
        className={cn(
          "flex items-center gap-1 pb-3 pt-5",
          compact ? "justify-between px-1" : "justify-between px-4",
        )}
      >
        <BrandMark
          href="/dashboard"
          onClick={onClose}
          size="sm"
          tone={deepMenu ? "inverse" : "default"}
          compact={compact}
          tagline={
            isSuperAdmin ? "Platform console" : (tenant?.name ?? "School")
          }
        />
        <button
          onClick={onClose}
          aria-label="Close menu"
          className="rounded-lg p-1.5 text-foreground-muted transition-colors hover:bg-surface-muted hover:text-foreground lg:hidden"
        >
          <X className="size-4" />
        </button>
        <button
          type="button"
          // Else the open search closes at the press, and the click finds a folded menu to expand.
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            setSearching(false);
            setFolded(!narrow);
          }}
          aria-label={narrow ? "Expand menu" : "Fold menu"}
          title={narrow ? "Expand menu" : "Fold menu"}
          className="hidden size-8 shrink-0 items-center justify-center rounded-lg text-foreground-muted transition-colors hover:bg-surface-muted hover:text-foreground lg:inline-flex"
        >
          {narrow ? <ChevronsRight className="size-4" aria-hidden /> : <ChevronsLeft className="size-4" aria-hidden />}
        </button>
      </div>

      <MenuSearch pages={pages} setOpen={setSearching} compact={compact} folds={folded && searching} deepMenu={deepMenu} onChoose={onClose} onReach={onReach}>
        <nav
          aria-label="Main"
          className="sidebar-scroll h-full overflow-y-auto px-3 pb-4"
        >
          {groups.map((group, gi) => (
            <div key={group.name} className={cn(gi > 0 && "mt-4")}>
              {compact ? (
                gi > 0 && <div aria-hidden className="mx-3 mb-2 h-px bg-border" />
              ) : (
                <p className="px-3 pb-1.5 text-[11px] font-bold uppercase tracking-wider text-foreground-muted">{group.name}</p>
              )}
              <ul className="space-y-0.5">{entriesOf(group.items).map((entry) => ("link" in entry ? renderLink(entry.link, compact) : renderSub(entry.sub, entry.items, compact)))}</ul>
            </div>
          ))}
        </nav>
      </MenuSearch>
    </div>
  );

  return (
    <>
      <aside
        className={cn(
          "app-sidebar hidden h-full shrink-0 border-r border-border bg-surface transition-[width] duration-300 ease-out lg:sticky lg:top-0 lg:block",
          narrow ? "w-[76px]" : "w-[260px]",
        )}
      >
        {render(narrow)}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div
            className="fade-in absolute inset-0 bg-slate-900/35 backdrop-blur-sm"
            onClick={onClose}
          />
          <aside className="app-sidebar slide-in-left absolute left-0 top-0 h-full w-72 border-r border-border bg-surface shadow-xl">
            {render(false)}
          </aside>
        </div>
      )}
    </>
  );
}
