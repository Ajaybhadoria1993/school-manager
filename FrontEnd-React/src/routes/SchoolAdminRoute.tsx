import { useEffect } from "react";
import { Outlet, useNavigate } from "react-router";
import { useAuth } from "../hooks/useAuth";

/** The school's own money (its subscription) is its administrator's alone. The API enforces this too. */
export default function SchoolAdminRoute() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const allowed = user?.role === "school_admin";

  useEffect(() => {
    if (user && !allowed) navigate("/dashboard", { replace: true });
  }, [user, allowed, navigate]);

  return allowed ? <Outlet /> : null;
}
