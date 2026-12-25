import { useState } from "react";
import { CreditCard } from "lucide-react";
import { useLocation, useNavigate } from "react-router";
import { useAuth } from "../../hooks/useAuth";
import { maySubscribe } from "../../utils/permissions";
import { extraMessage, renewalMessage } from "../../utils/subscription";
import { AppModal } from "../ui/AppModal";
import { Button } from "../ui/Button";

/**
 * The window the administrator meets on coming in, in the last days of the free or paid time and after it, and once the 15 days to pay for
 * students added after a yearly plan are over. It lives in the app's frame, so "Later" keeps it away until they come in again (a new sign-in or
 * a fresh load), not just until the next page.
 */
export function RenewalDialog() {
  const { user, tenant } = useAuth();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [closed, setClosed] = useState(false);
  const subscription = tenant?.subscription;
  const overdueExtra = subscription?.extra?.overdue ? subscription.extra : null;
  if (closed || !maySubscribe(user) || !subscription || (!subscription.warn && !overdueExtra) || pathname === "/subscription") return null;

  return (
    <AppModal
      title="Subscription"
      icon={CreditCard}
      tone={subscription.daysLeft < 0 || overdueExtra ? "danger" : "primary"}
      size="sm"
      onClose={() => setClosed(true)}
      footer={
        <>
          <Button type="button" variant="outline" onClick={() => setClosed(true)}>
            Later
          </Button>
          <Button
            type="button"
            onClick={() => {
              setClosed(true);
              navigate("/subscription");
            }}
          >
            Pay now
          </Button>
        </>
      }
    >
      {subscription.warn && (
        <>
          <p className="text-sm font-semibold text-foreground">{renewalMessage(subscription)}</p>
          <p className="text-sm text-foreground-muted">Choose a monthly or a yearly payment to continue.</p>
        </>
      )}
      {overdueExtra && <p className="text-sm font-semibold text-foreground">{extraMessage(overdueExtra)}</p>}
    </AppModal>
  );
}
