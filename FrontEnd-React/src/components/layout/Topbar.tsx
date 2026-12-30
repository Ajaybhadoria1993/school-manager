import { useState } from "react";
import { useNavigate } from "react-router";
import { Check, ChevronDown, CircleHelp, LogOut, Menu, Moon, Settings2, Sun } from "lucide-react";
import { HELP_GUIDE_URL } from "../../constants/contact";
import { PROFILE_ROLES } from "../../constants/profile";
import { useAuth } from "../../hooks/useAuth";
import { useGetMyPhotoQuery } from "../../redux/api/profileApi";
import { useMedium } from "../../hooks/useMedium";
import { useDismiss } from "../../hooks/useDismiss";
import { useAppTheme } from "../../theme/AppThemeProvider";
import { cn } from "../../utils/helpers";
import { ROLE_LABELS } from "./nav-config";
import { NotificationsBell } from "./NotificationsBell";
import { ChatButton } from "./ChatButton";
import { HistoryButton } from "./HistoryButton";
import { HeaderClock } from "./HeaderClock";
import { BranchSwitcher } from "./BranchSwitcher";
import { MediumSwitcher } from "./MediumSwitcher";
import { NewMenu } from "./NewMenu";
import { PlanAvatar } from "./PlanAvatar";
import { maySubscribe } from "../../utils/permissions";
import { PlanCard } from "./PlanCard";
import { planLook } from "./planLook";
import { YearSwitcher } from "./YearSwitcher";

function UserMenu() {
  const { user, tenant, logout } = useAuth();
  const { mode, setMode, theme } = useAppTheme();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const ref = useDismiss(open, () => setOpen(false));
  // The photo of someone who works at the school (Settings > Personal details), read once and kept.
  const photo = useGetMyPhotoQuery(undefined, { skip: !user || !PROFILE_ROLES.includes(user.role) }).data?.data.photo;
  if (!user) return null;
  const role = user.roleLabel ?? ROLE_LABELS[user.role];
  // Only whoever pays is told about the school's subscription (it comes with the session).
  const look = maySubscribe(user) && tenant?.subscription ? planLook(tenant.subscription) : null;
  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label="Account menu"
        className="flex items-center gap-2.5 rounded-full border border-border bg-surface py-1 pl-1 pr-3 max-sm:gap-0 max-sm:pr-1 transition-all hover:border-[#cbd5e1] hover:shadow-card"
      >
        <PlanAvatar name={user.name} photo={photo} look={look} />
        <span className="hidden text-left leading-tight sm:block">
          <span className="block max-w-40 text-sm leading-tight [overflow-wrap:anywhere] font-semibold text-foreground">
            {user.name}
          </span>
          <span className="block text-[11px] text-foreground-muted">
            {role}
          </span>
        </span>
        <ChevronDown
          className={cn(
            "size-4 text-foreground-muted transition-transform duration-200 max-sm:hidden",
            open && "rotate-180",
          )}
          aria-hidden
        />
      </button>
      {open && (
        <div role="menu" aria-label="Account options" className={cn("pop-in absolute right-0 top-12 z-30 origin-top-right rounded-2xl border border-border bg-surface p-2 shadow-float", look ? "w-80 max-w-[calc(100vw-2rem)]" : "w-64")}>
          {look ? (
            <div className="mb-1">
              <PlanCard name={user.name} role={role} photo={photo} look={look} onManage={() => setOpen(false)} />
            </div>
          ) : (
            <div className="px-3 py-2.5">
              <p className="text-sm font-bold [overflow-wrap:anywhere] text-foreground">
                {user.name}
              </p>
              <p className="text-xs text-foreground-muted [overflow-wrap:anywhere]">
                {user.email ?? user.username}
              </p>
            </div>
          )}
          <button
            role="menuitem"
            onClick={() => {
              setOpen(false);
              navigate("/settings");
            }}
            className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm font-semibold text-foreground transition-colors hover:bg-surface-muted"
          >
            <Settings2 className="size-4 text-foreground-muted" aria-hidden />
            <span>Settings</span>
          </button>
          {/* The light / dark switch is Classic's: the other looks (Settings > Appearance > Theme) are light only. */}
          {theme === "classic" && (
          <>
          <div className="my-1 h-px bg-border" />
          <div className="px-3 pb-1 pt-2 text-[10px] font-bold uppercase tracking-wider text-foreground-muted">
            Appearance
          </div>
          <div className="grid grid-cols-2 gap-1 px-1">
            <button
              role="menuitemradio"
              aria-checked={mode === "light"}
              onClick={() => setMode("light")}
              className={cn(
                "flex items-center justify-center gap-2 rounded-lg px-2 py-2 text-xs font-semibold transition-colors",
                mode === "light" ? "bg-primary-soft text-primary-deep" : "text-foreground-muted hover:bg-surface-muted hover:text-foreground",
              )}
            >
              <Sun className="size-3.5" aria-hidden />
              Light
              {mode === "light" && <Check className="size-3.5" aria-hidden />}
            </button>
            <button
              role="menuitemradio"
              aria-checked={mode === "dark"}
              onClick={() => setMode("dark")}
              className={cn(
                "flex items-center justify-center gap-2 rounded-lg px-2 py-2 text-xs font-semibold transition-colors",
                mode === "dark" ? "bg-primary-soft text-primary-deep" : "text-foreground-muted hover:bg-surface-muted hover:text-foreground",
              )}
            >
              <Moon className="size-3.5" aria-hidden />
              Dark
              {mode === "dark" && <Check className="size-3.5" aria-hidden />}
            </button>
          </div>
          </>
          )}
          <div className="my-1 h-px bg-border" />
          {/* A new tab, so that whatever is half filled in here stays. */}
          <a
            role="menuitem"
            href={HELP_GUIDE_URL}
            target="_blank"
            rel="noreferrer"
            onClick={() => setOpen(false)}
            className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-semibold text-foreground transition-colors hover:bg-surface-muted"
          >
            <CircleHelp className="size-4 text-foreground-muted" aria-hidden />
            Help guide
          </a>
          <button
            role="menuitem"
            onClick={() => logout()}
            className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-semibold text-danger transition-colors hover:bg-danger-soft"
          >
            <LogOut className="size-4" aria-hidden />
            Sign out
          </button>
        </div>
      )}
    </div>
  );
}

/**
 * The bar above every page: the menu button (phones), the school's name and under it the page's at the left; at the right, as in Infinity Medisetu, the
 * New button (what can be added, with its shortcuts), the time and date, the medium (and the year), the History panel (who changed what), the notifications and the account menu.
 * A person with a medium or a branch to switch has neither New nor the clock (2026-12-30, the owner: the bar was crowded). The school's name stands
 * out and is never cut, on any screen: it takes a second line when it must, and on a narrower screen the switches go under it.
 */
export function Topbar({
  onMenuClick,
  title,
  kicker,
  slotRef,
}: {
  onMenuClick: () => void;
  title: string;
  /** The menu heading of the page (People, Academics...), before its name. */
  kicker?: string;
  /** Gives out the free middle of the bar, where a page's search can stand (HeaderSlot). Empty, it takes no room. */
  slotRef?: (element: HTMLElement | null) => void;
}) {
  const { user, tenant } = useAuth();
  const switches = useMedium().mediums.length > 0;
  if (!user) return null;

  const school = user.role === "super_admin" ? "Platform console" : (tenant?.name ?? "Your school");

  return (
    <header className="sticky top-0 z-20 flex min-h-16 shrink-0 flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-border bg-surface/90 px-4 py-2 max-sm:px-3 backdrop-blur lg:px-8">
      <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3 xl:flex-[1_1_16rem]">
        <button
          onClick={onMenuClick}
          aria-label="Open menu"
          className="shrink-0 rounded-lg p-2 text-foreground-muted hover:bg-surface-muted max-sm:-ml-1 max-sm:p-1.5 lg:hidden"
        >
          <Menu className="size-5" />
        </button>
        <div className="min-w-0 leading-tight">
          <p className="text-base font-bold leading-tight text-primary [overflow-wrap:anywhere] max-[400px]:text-[13px] sm:text-lg">{school}</p>
          <p className="mt-0.5 text-xs font-semibold text-foreground-muted">
            {kicker && kicker !== school && (
              <>
                <span>{kicker}</span>
                <span aria-hidden> · </span>
              </>
            )}
            <span>{title}</span>
          </p>
        </div>
      </div>

      <div ref={slotRef} className="hidden min-w-56 max-w-xl flex-1 lg:[&:not(:empty)]:block" />

      {/* One row: the icons and the account always stand beside the school's name. Only the switches (branch, medium, year) go under it on a narrower screen. */}
      <div className="contents xl:ml-auto xl:flex xl:max-w-full xl:flex-wrap xl:items-center xl:justify-end xl:gap-3">
        <div className="order-1 flex shrink-0 items-center gap-3 empty:hidden max-md:hidden xl:order-none">
          <NewMenu shortcutsOnly={switches} />
          {!switches && <HeaderClock />}
        </div>
        <div className="order-2 flex w-full flex-wrap items-center justify-end gap-1.5 empty:hidden sm:gap-3 xl:order-none xl:w-auto">
          <BranchSwitcher />
          <MediumSwitcher />
          <YearSwitcher />
        </div>
        <div className="order-1 flex shrink-0 items-center sm:gap-2 xl:order-none xl:gap-3">
          <HistoryButton />
          <ChatButton />
          <NotificationsBell />
          <UserMenu />
        </div>
      </div>
    </header>
  );
}
