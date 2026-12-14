import { maySubscribe } from "../../utils/permissions";
import { Gift } from "lucide-react";
import { Link } from "react-router";
import { useAuth } from "../../hooks/useAuth";
import { formatDate } from "../../utils/helpers";
import { Card } from "../ui/Card";

/**
 * On the administrator's home page while the school is in its free time (the months the super admin gave it). In the last days the warning
 * bar and window say it instead, and once the school pays there is nothing to say here.
 */
export function FreePeriodCard() {
  const { user, tenant } = useAuth();
  const subscription = tenant?.subscription;
  if (!maySubscribe(user) || !subscription || subscription.state !== "free" || subscription.plan !== "free" || subscription.warn) return null;

  return (
    <Card className="flex flex-wrap items-center gap-x-4 gap-y-2 p-4">
      <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary-soft text-primary">
        <Gift className="size-5" aria-hidden />
      </span>
      <div className="min-w-0">
        <p className="text-sm font-semibold text-foreground">Free till {formatDate(subscription.validTill)}</p>
        <p className="text-sm text-foreground-muted">
          {subscription.daysLeft} {subscription.daysLeft === 1 ? "day" : "days"} left
        </p>
      </div>
      <Link to="/subscription" className="ml-auto text-sm font-semibold text-primary hover:underline">
        View subscription
      </Link>
    </Card>
  );
}
