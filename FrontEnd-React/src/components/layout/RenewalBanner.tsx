import { Link } from "react-router";
import { AlertTriangle } from "lucide-react";
import { useAuth } from "../../hooks/useAuth";
import { cn } from "../../utils/helpers";
import { maySubscribe } from "../../utils/permissions";
import { renewalMessage } from "../../utils/subscription";

/**
 * Across the app for the school's administrator, in the last days of the free or paid time and after it (docs/subscription.md). It only warns:
 * nothing is switched off. The session says it (`tenant.subscription`), so it costs no request.
 */
export function RenewalBanner() {
  const { user, tenant } = useAuth();
  const subscription = tenant?.subscription;
  if (!maySubscribe(user) || !subscription?.warn) return null;

  return (
    <div
      role="status"
      className={cn(
        "flex flex-wrap items-center gap-x-3 gap-y-1 border-b px-4 py-2 text-sm font-medium lg:px-8 print:hidden",
        subscription.daysLeft < 0 ? "border-danger-line bg-danger-soft text-danger" : "border-warning-line bg-warning-soft text-warning"
      )}
    >
      <AlertTriangle className="size-4 shrink-0" aria-hidden />
      <span>{renewalMessage(subscription)}</span>
      <Link to="/subscription" className="font-semibold underline underline-offset-2">
        Pay now
      </Link>
    </div>
  );
}
