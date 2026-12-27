import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { useNavigate, Link } from "react-router";
import { Search, X } from "lucide-react";
import { isPathOff, useFeaturesOff } from "../../features/featureFlags";
import { cn } from "../../utils/helpers";
import { searchPages, type FoundPage } from "./search-pages";

const SHORTCUT = /Mac|iPhone|iPad/.test(navigator.userAgent) ? "⌘ K" : "Ctrl K";

/** The start of a word that was typed, made to stand out in a page's name. */
function Marked({ text, query, deepMenu }: { text: string; query: string; deepMenu: boolean }) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return text.split(/(\s+)/).map((part, i) => {
    const hit = words.filter((word) => part.toLowerCase().startsWith(word)).sort((a, b) => b.length - a.length)[0];
    if (!hit) return part;
    return (
      <span key={i}>
        <mark className={cn("bg-transparent font-bold", deepMenu ? "text-orange" : "text-primary")}>{part.slice(0, hit.length)}</mark>
        {part.slice(hit.length)}
      </span>
    );
  });
}

/**
 * The menu's search, a box that always stands under the logo: what is typed is looked for among the pages the person may open
 * (search-pages.ts), and the answers take the menu's place. Arrows and Enter choose; Escape or the cross clears it. In a menu folded to icons
 * only the magnifying glass is left: pressed, the menu unfolds (`setOpen`) and the box grows out of it, and folds back when the search is over.
 * `children` is the menu itself: kept (hidden) behind the answers, so its scroll place is not lost.
 */
export function MenuSearch({
  pages,
  setOpen,
  compact,
  folds,
  deepMenu,
  onChoose,
  onReach,
  children,
}: {
  pages: FoundPage[];
  /** Unfolds a folded menu for the search, and lets it fold back; nothing changes in a menu that is not folded. */
  setOpen: (open: boolean) => void;
  /** The menu is folded to icons now: only the glass is drawn. */
  compact: boolean;
  /** The menu is unfolded only for this search. */
  folds: boolean;
  /** The menu's background is dark. */
  deepMenu: boolean;
  onChoose: () => void;
  /** The shortcut was pressed: on a narrow screen the menu is out of sight and comes in. */
  onReach: () => void;
  children: ReactNode;
}) {
  const [query, setQuery] = useState("");
  const [at, setAt] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const glass = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const listId = useId();
  const navigate = useNavigate();
  const featuresOff = useFeaturesOff();
  const isOff = (page: FoundPage) => isPathOff(page.href.split("?")[0], featuresOff);

  const open = !compact;
  // Folded by hand while something was typed: the next search starts empty.
  if (compact && query !== "") setQuery("");
  const asked = open && query.trim() !== "";
  const found = asked ? searchPages(pages, query) : [];

  const show = () => {
    // Focused in the press itself, or a phone does not bring up its keyboard. The box is still closed: it must not be scrolled into view.
    input.current?.focus({ preventScroll: true });
    setOpen(true);
  };
  // Ctrl + K (⌘ K on a Mac) from anywhere, except under a dialog: that is finished first.
  const reach = useRef(show);
  useEffect(() => {
    reach.current = () => {
      if (input.current?.offsetParent) {
        show();
        input.current.select();
        return;
      }
      // This menu is not on the screen (a narrow one): the drawer comes in, and its box gets the cursor.
      onReach();
      requestAnimationFrame(() => [...document.querySelectorAll<HTMLInputElement>('input[aria-label="Search the menu"]')].find((box) => box.offsetParent)?.focus());
    };
  });
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== "k") return;
      // The browser would open its own search.
      e.preventDefault();
      if (!e.repeat && !document.querySelector('[role="dialog"], [role="alertdialog"]')) reach.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const hide = () => {
    setOpen(false);
    setQuery("");
    setAt(0);
  };
  const choose = () => {
    hide();
    input.current?.blur();
    onChoose();
  };
  const moveTo = (next: number) => {
    setAt(next);
    list.current?.children[next]?.scrollIntoView?.({ block: "nearest" });
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    // Letters of Hindi and other scripts are put together with these keys.
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Escape") {
      e.preventDefault();
      hide();
      // Where the menu stays open the cursor stays in the box; a folded one gets back to its glass.
      if (folds) glass.current?.focus();
    } else if (e.key === "ArrowDown" && found.length > 0) {
      e.preventDefault();
      moveTo((at + 1) % found.length);
    } else if (e.key === "ArrowUp" && found.length > 0) {
      e.preventDefault();
      moveTo((at - 1 + found.length) % found.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      const page = found[at];
      if (!page) return;
      choose();
      navigate(page.href);
    }
  };

  return (
    <>
      <div role="search" className={cn("pb-3 transition-[padding] duration-300", compact ? "px-[17px]" : "px-4")}>
        <div
          className={cn(
            "relative flex h-10 items-center overflow-hidden rounded-xl border transition-[width,border-color,background-color,box-shadow] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
            open ? "w-full" : "w-10",
            "border-border bg-surface-muted/60 hover:bg-surface-muted focus-within:border-foreground-muted/60 focus-within:bg-surface-muted focus-within:shadow-sm",
          )}
        >
          <button
            ref={glass}
            type="button"
            aria-label="Search the menu"
            // Beside an open box it is only its picture.
            aria-hidden={open || undefined}
            tabIndex={open ? -1 : 0}
            title={open ? undefined : `Search the menu (${SHORTCUT})`}
            // The box keeps the cursor when its own glass is pressed.
            onMouseDown={(e) => open && e.preventDefault()}
            onClick={show}
            className="group flex h-full w-[38px] shrink-0 items-center justify-center rounded-xl text-foreground-muted transition-colors hover:text-foreground focus-visible:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/50"
          >
            <Search className={cn("size-[17px] transition-transform duration-300 motion-reduce:transition-none", !open && "group-hover:scale-110")} aria-hidden />
          </button>
          <input
            ref={input}
            type="text"
            role="combobox"
            aria-label="Search the menu"
            aria-keyshortcuts="Control+K Meta+K"
            aria-expanded={asked}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={found[at] ? `${listId}-${at}` : undefined}
            aria-hidden={!open || undefined}
            tabIndex={open ? 0 : -1}
            value={query}
            maxLength={60}
            autoComplete="off"
            spellCheck={false}
            enterKeyHint="go"
            placeholder="Search menu"
            onChange={(e) => {
              setQuery(e.target.value);
              setAt(0);
            }}
            onKeyDown={onKeyDown}
            onBlur={() => query.trim() === "" && hide()}
            // 16px on a phone: with smaller letters an iPhone zooms the page in.
            className={cn(
              "h-full min-w-0 flex-1 bg-transparent text-base text-foreground outline-none transition-opacity duration-200 placeholder:text-foreground-muted lg:text-sm",
              open ? "opacity-100 delay-100" : "pointer-events-none opacity-0",
            )}
          />
          {/* Its shortcut, where there is a keyboard. */}
          {open && !asked && (
            <kbd aria-hidden className="fade-in pointer-events-none absolute right-2 hidden rounded-md border border-border bg-surface px-1.5 py-0.5 font-sans text-[10px] font-semibold text-foreground-muted lg:block">
              {SHORTCUT}
            </kbd>
          )}
          <button
            type="button"
            aria-label="Clear search"
            aria-hidden={!asked || undefined}
            tabIndex={asked ? 0 : -1}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              setQuery("");
              setAt(0);
              input.current?.focus();
            }}
            className={cn(
              "mr-1 flex size-7 shrink-0 items-center justify-center rounded-lg text-foreground-muted transition-[opacity,color,transform] duration-200 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50",
              asked ? "rotate-0 opacity-100" : "pointer-events-none -rotate-90 opacity-0",
            )}
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>
      </div>

      <div className={cn("min-h-0 flex-1", asked && "hidden")}>{children}</div>

      {asked && (
        <div className="fade-in sidebar-scroll min-h-0 flex-1 overflow-y-auto px-3 pb-4">
          <p role="status" className={cn("px-3 pb-1.5 text-[11px] font-bold uppercase tracking-wider text-foreground-muted", found.length === 0 && "sr-only")}>
            {found.length === 0 ? "Nothing found" : `${found.length} found`}
          </p>
          {found.length === 0 && (
            <div className="px-3 py-6 text-center">
              <Search className="mx-auto size-6 text-foreground-muted" aria-hidden />
              <p className="mt-2 break-words text-sm font-semibold text-foreground">Nothing found for “{query.trim()}”</p>
              <p className="mt-1 text-xs text-foreground-muted">Try another word, such as fees, attendance or result.</p>
            </div>
          )}
          <ul ref={list} id={listId} role="listbox" aria-label="Pages found" className="space-y-0.5">
            {found.map((page, i) => {
              const off = isOff(page);
              const Icon = page.icon;
              return (
                <li key={page.href} role="presentation">
                  <Link
                    id={`${listId}-${i}`}
                    role="option"
                    aria-selected={i === at}
                    aria-disabled={off || undefined}
                    tabIndex={-1}
                    to={page.href}
                    onMouseDown={(e) => e.preventDefault()}
                    onMouseMove={() => i !== at && setAt(i)}
                    onClick={(e) => {
                      // Opened in a new tab: the search stays as it is.
                      if (!e.ctrlKey && !e.metaKey && !e.shiftKey) choose();
                    }}
                    className={cn("flex items-center gap-3 rounded-xl px-2 py-1.5 transition-colors", i === at ? "bg-surface-muted text-foreground" : "text-foreground-muted")}
                  >
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-surface-muted">
                      <Icon className="size-[17px]" aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1 leading-tight">
                      <span className="block truncate text-[15px] font-medium">
                        <Marked text={page.label} query={query} deepMenu={deepMenu} />
                      </span>
                      <span className="mt-0.5 block truncate text-[11px] text-foreground-muted">{page.place}</span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </>
  );
}
