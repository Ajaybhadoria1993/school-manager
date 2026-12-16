import { FeatureGate } from "../../features/FeatureGate";
import { useSearchParams } from "react-router";
import { Building2, Check, MailOpen, Moon, Palette, Sun, UserRound, type LucideIcon } from "lucide-react";
import { PROFILE_ROLES } from "../../constants/profile";
import { useAuth } from "../../hooks/useAuth";
import { LetterTemplatesTab } from "../../components/settings/LetterTemplatesTab";
import { PersonalDetailsTab } from "../../components/settings/PersonalDetailsTab";
import { SchoolDetailsTab } from "../../components/settings/SchoolDetailsTab";
import { WhatsAppSettingCard } from "../../components/settings/WhatsAppSettingCard";
import { StudentFormHeader } from "../../components/students/StudentFormHeader";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { ACCENT_PRESETS, useAppTheme } from "../../theme/AppThemeProvider";
import { THEMES } from "../../theme/themes";
import { cn } from "../../utils/helpers";
import { canOnSchool } from "../../utils/permissions";

const choice =
  "flex min-h-14 items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20";

type Tab = "school" | "personal" | "letters" | "appearance";

/**
 * Settings: **School details** (the school's administrator: the logo and the school's details), **Personal details** (everyone who works at
 * the school: their photo and details, docs/profiles.md), **Letter templates** (who may change letters, docs/letters.md) and **Appearance** (this
 * device's look). The tab is kept in the address.
 */
export default function SettingsPage() {
  const { user } = useAuth();
  const role = user?.role;
  const [params, setParams] = useSearchParams();
  const tabs: { id: Tab; label: string; icon: LucideIcon }[] = [
    ...(role === "school_admin" ? [{ id: "school" as const, label: "School details", icon: Building2 }] : []),
    ...(role && PROFILE_ROLES.includes(role) ? [{ id: "personal" as const, label: "Personal details", icon: UserRound }] : []),
    ...(role !== "super_admin" && canOnSchool(user, "letters.manage") ? [{ id: "letters" as const, label: "Letter templates", icon: MailOpen }] : []),
    { id: "appearance", label: "Appearance", icon: Palette },
  ];
  const tab = tabs.find((t) => t.id === params.get("tab"))?.id ?? tabs[0].id;

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6">
      <StudentFormHeader title="Settings" crumbs={[{ label: "Dashboard", to: "/dashboard" }]} />

      <div className="grid items-start gap-5 xl:grid-cols-[15rem_minmax(0,1fr)]">
        <Card className="p-3">
          <nav aria-label="Settings sections" className="flex flex-wrap gap-1 xl:flex-col">
            {tabs.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                aria-current={tab === id ? "page" : undefined}
                onClick={() => setParams({ tab: id }, { replace: true })}
                className={cn(
                  "flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2.5 text-left text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20",
                  tab === id ? "bg-primary-soft text-primary-deep" : "text-foreground-muted hover:bg-surface-muted hover:text-foreground"
                )}
              >
                <Icon className="size-4" aria-hidden />
                {label}
              </button>
            ))}
          </nav>
        </Card>

        {tab === "school" && (
          <div className="min-w-0 space-y-5">
            <SchoolDetailsTab />
            <FeatureGate feature="whatsapp" className="block">
              <WhatsAppSettingCard />
            </FeatureGate>
          </div>
        )}
        {tab === "personal" && <PersonalDetailsTab />}
        {tab === "letters" && <LetterTemplatesTab />}
        {tab === "appearance" && <Appearance />}
      </div>
    </div>
  );
}

function Appearance() {
  const { mode, accent, theme, setMode, setAccent, setTheme } = useAppTheme();
  const pickedPreset = ACCENT_PRESETS.some((preset) => preset.color.toLowerCase() === accent.toLowerCase());

  return (
        <Card className="overflow-hidden p-0">
          <div className="flex items-center gap-3 border-b border-border px-5 py-4 sm:px-6">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
              <Palette className="size-5" aria-hidden />
            </span>
            <div>
              <h2 className="text-section-heading">Appearance</h2>
              <p className="text-sm text-foreground-muted">Choose a color and display mode that feel right to you.</p>
            </div>
          </div>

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
