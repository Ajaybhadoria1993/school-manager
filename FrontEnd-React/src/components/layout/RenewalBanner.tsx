import { Link } from "react-router";
import { AlertTriangle } from "lucide-react";
import { useAuth } from "../../hooks/useAuth";
import { cn } from "../../utils/helpers";
import { maySubscribe } from "../../utils/permissions";
import { extraMessage, renewalMessage } from "../../utils/subscription";

/**
 * Across the app for the school's administrator (docs/subscription.md). It only warns: nothing is switched off. One bar in the last days of the
 * free or paid time and after it; one while students added after a yearly plan are not paid for (red once their 15 days are over). The session
 * says both (`tenant.subscription`), so it costs no request.
 */
export function RenewalBanner() {
  const { user, tenant } = useAuth();
  const subscription = tenant?.subscription;
  if (!maySubscribe(user) || !subscription) return null;
  const { extra } = subscription;

  return (
    <>
      {subscription.warn && <Bar danger={subscription.daysLeft < 0} message={renewalMessage(subscription)} />}
      {extra && <Bar danger={extra.overdue} message={extraMessage(extra)} />}
    </>
  );
}

function Bar({ danger, message }: { danger: boolean; message: string }) {
  return (
    <div
      role="status"
      className={cn(
        "flex flex-wrap items-center gap-x-3 gap-y-1 border-b px-4 py-2 text-sm font-medium lg:px-8 print:hidden",
        danger ? "border-danger-line bg-danger-soft text-danger" : "border-warning-line bg-warning-soft text-warning"
      )}
    >
      <AlertTriangle className="size-4 shrink-0" aria-hidden />
      <span>{message}</span>
      <Link to="/subscription" className="font-semibold underline underline-offset-2">
        Pay now
      </Link>
    </div>
  );
}
