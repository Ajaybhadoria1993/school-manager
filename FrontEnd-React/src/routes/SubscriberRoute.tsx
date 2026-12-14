import { useEffect } from "react";
import { Outlet, useNavigate } from "react-router";
import { useAuth } from "../hooks/useAuth";
import { maySubscribe } from "../utils/permissions";

/** The school's own money (its subscription): its administrator, and whoever was given it. The API enforces this too. */
export default function SubscriberRoute() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const allowed = maySubscribe(user);

  useEffect(() => {
    if (user && !allowed) navigate("/dashboard", { replace: true });
  }, [user, allowed, navigate]);

  return allowed ? <Outlet /> : null;
}
