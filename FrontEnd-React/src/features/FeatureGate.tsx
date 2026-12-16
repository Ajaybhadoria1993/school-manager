import type { ReactNode } from "react";
import { Lock } from "lucide-react";
import { cn } from "../utils/helpers";
import { Card } from "../components/ui/Card";
import { FEATURE_OFF_WORDS, UPGRADE_WORDS, pathsOff, useFeatureOff, useFeaturesOff, type FeatureKey } from "./featureFlags";

/**
 * A control of a switched off feature: still there so the school knows it exists, but grey and dead (`inert` takes it out of clicks, the
 * keyboard and screen readers). While the feature is on, the children are drawn as they are.
 */
export function FeatureGate({ feature, className, children }: { feature: FeatureKey; className?: string; children: ReactNode }) {
  if (!useFeatureOff(feature)) return <>{children}</>;
  return (
    <span data-feature-off={feature} className={cn("inline-block cursor-not-allowed", className)}>
      <span inert className="block select-none opacity-50 grayscale">
        {children}
      </span>
    </span>
  );
}

/** What stands in place of a switched off page or tab, reached by its address or an old link. */
export function FeatureOffNotice() {
  return (
    <Card className="flex flex-col items-center gap-3 px-5 py-12 text-center">
      <Lock className="size-8 text-foreground-muted" aria-hidden />
      <h2 className="text-section-heading">{UPGRADE_WORDS}</h2>
      <p className="text-sm text-foreground-muted">{FEATURE_OFF_WORDS}</p>
    </Card>
  );
}

/** Greys every link of the app that leads to a switched off page (menu, dashboard tiles, the New menu, the chat button) in one place. */
export function FeatureLinkStyles() {
  const paths = pathsOff(useFeaturesOff());
  if (paths.length === 0) return null;
  const links = paths.flatMap((p) => [`a[href="${p}"]`, `a[href^="${p}/"]`, `a[href^="${p}?"]`]);
  return <style>{`${links.join(",")}{opacity:.4!important;filter:grayscale(1);cursor:not-allowed!important}`}</style>;
}
