import { useEffect } from "react";
import { Outlet, useNavigate } from "react-router";
import { useAuth } from "../hooks/useAuth";
import type { AuthUser } from "../types";
import { can, canOnSchool } from "../utils/permissions";

/**
 * A page for the people the school has allowed (the Permissions page): the school admin and the principal always, anyone else when their
 * kind of person has one of `keys`. Others are sent to their home. The API checks every request too; this only avoids a page whose
 * buttons would all be refused. `schoolWide`: a page about the whole school, where a teacher's own list does not count (only what a staff
 * role gives them: utils/permissions.ts `canOnSchool`). `may`: a rule of its own in place of keys, for a page full access alone does not open.
 */
export default function PermissionRoute({ keys = [], schoolWide = false, may }: { keys?: string[]; schoolWide?: boolean; may?: (user: AuthUser | null) => boolean }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const allowed = may ? may(user) : schoolWide ? canOnSchool(user, ...keys) : can(user, ...keys);

  useEffect(() => {
    if (user && !allowed) navigate("/dashboard", { replace: true });
  }, [user, allowed, navigate]);

  return allowed ? <Outlet /> : null;
}
