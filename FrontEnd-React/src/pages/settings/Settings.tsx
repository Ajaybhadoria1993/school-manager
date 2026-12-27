import { Link, useSearchParams } from "react-router";
import { Building2, Check, FileSpreadsheet, MailOpen, Moon, Palette, Pencil, Sun, UserRound, type LucideIcon } from "lucide-react";
import { FeatureGate } from "../../features/FeatureGate";
import { PROFILE_ROLES } from "../../constants/profile";
import { useAuth } from "../../hooks/useAuth";
import { LetterTemplatesTab } from "../../components/settings/LetterTemplatesTab";
import { PersonalDetailsTab } from "../../components/settings/PersonalDetailsTab";
import { SchoolDetailsTab } from "../../components/settings/SchoolDetailsTab";
import { SchoolOverview } from "../../components/settings/SchoolOverview";
import { MarksheetTab } from "../../components/settings/marksheet/MarksheetTab";
import { WhatsAppSettingCard } from "../../components/settings/WhatsAppSettingCard";
import { useTrailTab } from "../../components/layout/trailContext";
import { StudentFormHeader } from "../../components/students/StudentFormHeader";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { PageBackNav } from "../../components/ui/PageBackNav";
import { ACCENT_PRESETS, useAppTheme } from "../../theme/AppThemeProvider";
import { THEMES } from "../../theme/themes";
import { cn } from "../../utils/helpers";
import { canOnSchool } from "../../utils/permissions";

const choice =
  "flex min-h-14 items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20";

type SectionId = "personal" | "appearance" | "school" | "letters" | "marksheet";
interface Section {
  id: SectionId;
  label: string;
  icon: LucideIcon;
}

/**
 * Settings (opened from the account menu at the top): the sections are listed at the left under their headings and the chosen one is beside
 * them (2026-12-20). **Personal details** (everyone who works at the school, docs/profiles.md), **Appearance** (this device's look), **School
 * details** (the admin, and whoever was given *school.settings*: the school as saved, and *Edit Profile* for its form, branches and WhatsApp
 * messages) **Letter templates** (who may change letters, docs/letters.md) and **Marksheet template** (who may manage documents). The section is kept in the address. A new setting is one more
 * row in `groups` and its content below.
 */
export default function SettingsPage() {
  const { user } = useAuth();
  const role = user?.role;
  const [params, setParams] = useSearchParams();
  const ofSchool = (key: string) => role !== "super_admin" && canOnSchool(user, key);
  const groups: { label: string; items: Section[] }[] = [
    {
      label: "Your account",
      items: [
        ...(role && PROFILE_ROLES.includes(role) ? [{ id: "personal" as const, label: "Personal details", icon: UserRound }] : []),
        { id: "appearance" as const, label: "Appearance", icon: Palette },
      ],
    },
    {
      label: "School",
      items: [
        ...(ofSchool("school.settings") ? [{ id: "school" as const, label: "School details", icon: Building2 }] : []),
        ...(ofSchool("letters.manage") ? [{ id: "letters" as const, label: "Letter templates", icon: MailOpen }] : []),
        ...(ofSchool("documents.manage") ? [{ id: "marksheet" as const, label: "Marksheet template", icon: FileSpreadsheet }] : []),
      ],
    },
  ].filter((group) => group.items.length > 0);
  const sections = groups.flatMap((group) => group.items);
  const section = sections.find((item) => item.id === params.get("tab")) ?? sections[0];
  const editing = section.id === "school" && params.get("edit") === "1";
  useTrailTab(section.label);

  return (
    <div className="space-y-5">
      {/* The marksheet needs the height: the bar at the top already says Settings, so only the way back is drawn, above the list. */}
      {section.id !== "marksheet" && <StudentFormHeader title="Settings" crumbs={[{ label: "Dashboard", to: "/dashboard" }]} />}

      <div className="grid items-start gap-5 lg:grid-cols-[15rem_minmax(0,1fr)]">
        {/* On a small screen the list is a strip above, scrolled sideways. */}
        <aside className={cn("min-w-0 rounded-2xl border border-border bg-surface p-2 shadow-card", section.id !== "marksheet" && "lg:sticky lg:top-24")}>
          {section.id === "marksheet" && <PageBackNav className="px-1 pb-2 pt-1" crumbs={[{ label: "Dashboard", to: "/dashboard" }, { label: "Settings" }]} />}
          <nav aria-label="Settings sections" className="flex gap-1 overflow-x-auto lg:flex-col lg:overflow-visible">
            {groups.map((group, index) => (
              <div key={group.label} className={cn("flex gap-1 lg:flex-col", index > 0 && "lg:mt-1 lg:border-t lg:border-border lg:pt-1")}>
                <p className="hidden px-3 pb-1 pt-2 text-[11px] font-bold uppercase tracking-wider text-foreground-muted lg:block">{group.label}</p>
                {group.items.map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    type="button"
                    aria-current={section.id === id ? "page" : undefined}
                    onClick={() => setParams({ tab: id }, { replace: true })}
                    className={cn(
                      "flex cursor-pointer items-center gap-3 whitespace-nowrap rounded-xl border px-3 py-2.5 text-left text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20",
                      section.id === id ? "border-primary/30 bg-primary-soft text-primary" : "border-transparent text-foreground hover:bg-surface-muted"
                    )}
                  >
                    <Icon className={cn("size-4 shrink-0", section.id !== id && "text-foreground-muted")} aria-hidden />
                    {label}
                  </button>
                ))}
              </div>
            ))}
          </nav>
        </aside>

        <section aria-labelledby="settings-section" className="min-w-0 space-y-5">
          {/* The marksheet fills the screen: its heading is read, not drawn. */}
          {section.id === "marksheet" && <h2 id="settings-section" className="sr-only">{section.label}</h2>}
          {section.id !== "marksheet" && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-surface px-4 py-3 shadow-card sm:px-5">
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
                <section.icon className="size-5" aria-hidden />
              </span>
              <h2 id="settings-section" className="text-section-heading">{section.label}</h2>
            </div>
            {section.id === "school" && !editing && (
              <Link to="?tab=school&edit=1" className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary-deep focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20">
                <Pencil className="size-4" aria-hidden />
                Edit Profile
              </Link>
            )}
          </div>
          )}

          {section.id === "personal" && <PersonalDetailsTab />}
          {section.id === "appearance" && <Appearance />}
          {section.id === "school" && !editing && <SchoolOverview />}
          {editing && (
            <>
              <SchoolDetailsTab />
              <FeatureGate feature="whatsapp" className="block">
                <WhatsAppSettingCard />
              </FeatureGate>
            </>
          )}
          {section.id === "letters" && <LetterTemplatesTab />}
          {section.id === "marksheet" && (
            <FeatureGate feature="documents" className="block">
              <MarksheetTab />
            </FeatureGate>
          )}
        </section>
      </div>
    </div>
  );
}

function Appearance() {
  const { mode, accent, theme, setMode, setAccent, setTheme } = useAppTheme();
  const pickedPreset = ACCENT_PRESETS.some((preset) => preset.color.toLowerCase() === accent.toLowerCase());

  return (
        <Card className="overflow-hidden p-0">
          <div className="space-y-7 p-5 sm:p-6">
            <fieldset>
              <legend className="text-sm font-semibold text-foreground">Theme</legend>
              <div className="mt-4 grid gap-3 sm:grid-cols-3">
                {THEMES.map((item) => {
                  const selected = theme === item.id;
                  // Classic's picture shows the accent in use now: the other looks have colours of their own.
                  const swatches = item.id === "classic" ? { ...item.swatches, accent } : item.swatches;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setTheme(item.id)}
                      className={cn(
                        "flex flex-col gap-3 rounded-xl border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20",
                        selected ? "border-primary bg-primary-soft/60" : "border-border bg-surface hover:bg-surface-muted",
                      )}
                    >
                      {/* A small picture of the look: its menu at the left, its page, and an accent bar and a box on the page. */}
                      <span aria-hidden className="flex h-20 overflow-hidden rounded-lg border border-border" style={{ backgroundColor: swatches.page }}>
                        <span className="w-1/4 shrink-0" style={{ backgroundColor: swatches.menu, borderRight: "1px solid rgb(0 0 0 / 0.08)" }} />
                        <span className="flex flex-1 flex-col gap-1.5 p-2">
                          <span className="h-2 w-2/5 rounded-full" style={{ backgroundColor: swatches.accent }} />
                          <span className="h-5 rounded-md border border-black/10 bg-white" />
                          <span className="h-2 w-3/5 rounded-full bg-black/10" />
                        </span>
                      </span>
                      <span className="flex items-start gap-2">
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-semibold text-foreground">{item.name}</span>
                          <span className="mt-0.5 block text-xs text-foreground-muted">{item.description}</span>
                        </span>
                        {selected && <Check className="size-4 shrink-0 text-primary" aria-hidden />}
                      </span>
                    </button>
                  );
                })}
              </div>
            </fieldset>

            {/* The accent colour and the display mode are Classic's: the other looks are light, with colours of their own. */}
            {theme === "classic" && (
            <>
            <fieldset>
              <legend className="text-sm font-semibold text-foreground">Accent color</legend>
              <p className="mt-1 text-sm text-foreground-muted">Used for selected menu items, buttons, links, and chart highlights.</p>
              <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {ACCENT_PRESETS.map((preset) => {
                  const selected = accent.toLowerCase() === preset.color.toLowerCase();
                  return (
                    <button
                      key={preset.color}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setAccent(preset.color)}
                      className={cn(choice, selected ? "border-primary bg-primary-soft/60 text-foreground" : "border-border bg-surface text-foreground hover:bg-surface-muted")}
                    >
                      <span className="size-6 shrink-0 rounded-full ring-2 ring-surface ring-offset-2 ring-offset-surface-muted" style={{ backgroundColor: preset.color }} aria-hidden />
                      <span className="min-w-0 flex-1 text-sm font-medium">{preset.name}</span>
                      {selected && <Check className="size-4 text-primary" aria-label="Selected" />}
                    </button>
                  );
                })}
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-3 rounded-xl border border-border bg-surface-muted/60 px-3 py-2.5">
                <label htmlFor="custom-accent" className="flex-1 text-sm font-medium text-foreground">Custom color</label>
                <span className="text-xs font-medium uppercase text-foreground-muted">{accent}</span>
                <input
                  id="custom-accent"
                  type="color"
                  value={accent}
                  onChange={(event) => setAccent(event.target.value)}
                  aria-label="Choose a custom accent color"
                  className="size-9 cursor-pointer rounded-lg border border-border bg-surface p-1"
                />
                {!pickedPreset && <span className="sr-only">Custom color selected</span>}
              </div>
            </fieldset>

            <fieldset>
              <legend className="text-sm font-semibold text-foreground">Display mode</legend>
              <p className="mt-1 text-sm text-foreground-muted">Switch between a bright workspace and a darker one.</p>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {([
                  { value: "light", label: "Light", description: "Bright surfaces", Icon: Sun },
                  { value: "dark", label: "Dark", description: "Easy on the eyes in low light", Icon: Moon },
                ] as const).map(({ value, label, description, Icon }) => {
                  const selected = mode === value;
                  return (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setMode(value)}
                      className={cn(choice, "min-h-20", selected ? "border-primary bg-primary-soft/60" : "border-border bg-surface hover:bg-surface-muted")}
                    >
                      <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-xl", selected ? "bg-primary text-primary-foreground" : "bg-surface-muted text-foreground-muted")}>
                        <Icon className="size-5" aria-hidden />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-semibold text-foreground">{label}</span>
                        <span className="mt-0.5 block text-xs text-foreground-muted">{description}</span>
                      </span>
                      {selected && <Check className="size-4 shrink-0 text-primary" aria-hidden />}
                    </button>
                  );
                })}
              </div>
            </fieldset>
            </>
            )}

            <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border bg-surface-muted/50 p-4 sm:p-5">
              <div>
                <h3 className="text-sm font-semibold text-foreground">Live preview</h3>
                <p className="mt-1 text-sm text-foreground-muted">Your choice applies immediately and is saved on this device.</p>
              </div>
              <Button type="button">Primary action</Button>
            </div>
          </div>
        </Card>
  );
}
