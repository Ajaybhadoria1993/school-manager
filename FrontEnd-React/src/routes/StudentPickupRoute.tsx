import { useEffect } from "react";
import { Outlet, useNavigate } from "react-router";
import { useAuth } from "../hooks/useAuth";
import { canStudentPickup } from "../utils/permissions";

/** Admins audit the register; only the assigned staff role may open the live dismissal queue. */
export default function StudentPickupRoute() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const allowed = canStudentPickup(user, "pickup.view", "pickup.register");

  useEffect(() => {
    if (user && !allowed) navigate("/dashboard", { replace: true });
  }, [user, allowed, navigate]);

  return allowed ? <Outlet /> : null;
}
