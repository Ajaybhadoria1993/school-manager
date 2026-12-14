import { useState } from "react";
import { CreditCard } from "lucide-react";
import { useLocation, useNavigate } from "react-router";
import { useAuth } from "../../hooks/useAuth";
import { maySubscribe } from "../../utils/permissions";
import { renewalMessage } from "../../utils/subscription";
import { AppModal } from "../ui/AppModal";
import { Button } from "../ui/Button";

/**
 * The window the administrator meets on coming in, in the last days of the free or paid time and after it. It lives in the app's frame, so
 * "Later" keeps it away until they come in again (a new sign-in or a fresh load), not just until the next page.
 */
export function RenewalDialog() {
  const { user, tenant } = useAuth();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [closed, setClosed] = useState(false);
  const subscription = tenant?.subscription;
  if (closed || !maySubscribe(user) || !subscription?.warn || pathname === "/subscription") return null;

  return (
    <AppModal
      title="Subscription"
      icon={CreditCard}
      tone={subscription.daysLeft < 0 ? "danger" : "primary"}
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
      <p className="text-sm font-semibold text-foreground">{renewalMessage(subscription)}</p>
      <p className="text-sm text-foreground-muted">Choose a monthly or a yearly payment to continue.</p>
    </AppModal>
  );
}
