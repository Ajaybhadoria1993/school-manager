/** The main admin's request to change their own post (`/role-change`, answered at `/tenants/role-changes`). */
export type RoleChangeStatus = "pending" | "approved" | "rejected" | "cancelled";

export interface RoleChange {
  id: string;
  from: string;
  to: string;
  reason: string;
  status: RoleChangeStatus;
  /** Why it was rejected. */
  note: string | null;
  createdAt: string;
  decidedAt: string | null;
}

export interface MyRoleChange {
  /** The admin's post now; null for an older school that has none. */
  current: string | null;
  request: RoleChange | null;
}

export type PlatformRoleChange = RoleChange & { school: string; schoolId: string; admin: string; email: string | null };
