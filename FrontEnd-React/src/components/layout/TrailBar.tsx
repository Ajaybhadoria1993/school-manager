import { useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import type { UserRole } from "../../types";
import { TrailView, type Crumb } from "../ui/PageBackNav";
import { groupLabel, pageTitleOf, type NavItem } from "./nav-config";
import { TrailContext, TrailTabContext } from "./trailContext";

/** The menu's heading and row above a page. Main and Account say nothing about where one is, and the platform team has a single heading. */
function placeOf(item: NavItem | undefined, role: UserRole): string[] {
  if (!item) return [];
  const heading = item.group === "Main" || item.group === "Account" || role === "super_admin" ? undefined : groupLabel(item.group, role);
  return [heading, item.submenu].filter((step): step is string => !!step);
}

/**
 * The strip under the top bar that says where the person is, with the way back (2026-12-27, the owner): Back, then Dashboard > the menu's
 * heading and row > the page's own steps > its open tab. It stands outside what scrolls, so it is always in sight. A page's own trail
 * (`PageBackNav`) is drawn in it; a page without one gets the menu's. The dashboard is the start: no strip.
 */
export function TrailProvider({ item, role, title, hidden, topbar, children }: {
  /** The menu entry of the page. */
  item: NavItem | undefined;
  role: UserRole;
  /** What a page that is not in the menu is called (Chat). */
  title?: string;
  hidden: boolean;
  topbar: ReactNode;
  children: ReactNode;
}) {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  // In the order they were drawn: the first is the page's own row of tabs, a later one stands inside it.
  const [tabs, setTabs] = useState<{ id: string; label: string }[]>([]);
  const tell = useCallback((id: string, label: string | null) => {
    setTabs((was) => {
      if (label === null) return was.some((t) => t.id === id) ? was.filter((t) => t.id !== id) : was;
      return was.some((t) => t.id === id) ? was.map((t) => (t.id === id ? { id, label } : t)) : [...was, { id, label }];
    });
  }, []);
  const tab = tabs[0]?.label ?? null;
  const trail = useMemo(() => ({ slot, place: placeOf(item, role), tab }), [slot, item, role, tab]);
  const name = title ?? (item && pageTitleOf(item));

  return (
    <TrailContext.Provider value={trail}>
      <TrailTabContext.Provider value={tell}>
        {topbar}
        {!hidden && (
          <div className="shrink-0 border-b border-border bg-surface px-4 lg:px-8 print:hidden">
            {/* While a page changes, the old one's trail and the new one's can both be here for a moment: only the last is shown. */}
            <div ref={setSlot} className="peer [&>*:not(:last-child)]:hidden" />
            <div className="peer-[:not(:empty)]:hidden">
              <MenuTrail name={name} />
            </div>
          </div>
        )}
        {children}
      </TrailTabContext.Provider>
    </TrailContext.Provider>
  );
}

function MenuTrail({ name }: { name: string | undefined }) {
  const trail = useContext(TrailContext);
  const crumbs: Crumb[] = name ? [{ label: name }] : [];
  return <TrailView crumbs={crumbs} place={trail?.place ?? []} tab={trail?.tab ?? null} />;
}
