import type { TenantState } from "./tenant";

export type UserRole =
  | "super_admin"
  | "school_admin"
  | "principal"
  | "accountant"
  | "teacher"
  | "receptionist"
  | "management"
  | "staff"
  | "parent"
  | "student";

/** The user as the API returns it (never contains a password or hash). */
export interface AuthUser {
  id: string;
  name: string;
  /** null for a person who signs in with a username only (a teacher may have no email). */
  email: string | null;
  username: string | null;
  role: UserRole;
  /** A staff member's own title ("Librarian", a role the school wrote); shown instead of the role's name. null for everyone else. */
  roleLabel?: string | null;
  tenantId: string | null;
  emailVerifiedAt: string | null;
  /**
   * What this person may do, by the school's Permissions: everything for the school admin and the principal, the list of their kind for
   * anyone else (utils/permissions.ts `can`). Sent with the session; the server checks every request again.
   */
  permissions?: string[];
  /**
   * Which of `permissions` work on the whole school's pages (Students, Fees, every class's attendance): all of them for a staff login, none for a
   * parent; for a teacher, what their staff role gives when they are also on the staff (a Coordinator who takes a class, 2026-11-26).
   */
  schoolPermissions?: string[];
  /** A teacher who is the class teacher, Mother teacher or helper teacher of some class: their menu has My class. */
  holdsClass?: boolean;
  /** Answers change requests (docs/requests.md): the school admin, and the principal when the admin allows it. Nothing given is locked for them. */
  decidesRequests?: boolean;
}

/** Returned by login, reset-password and accept-invite. */
export interface SessionPayload {
  user: AuthUser;
  tenant: TenantState | null;
  accessToken: string;
  refreshToken: string;
  /** Alias of accessToken. */
  token: string;
}

export interface MePayload {
  user: AuthUser;
  tenant: TenantState | null;
}

/** What the accept-invite page shows before the admin chooses a password. */
export interface InviteInfo {
  email: string;
  schoolName: string;
  expiresAt: string;
  /** "invite": the platform team invited this school. "signup": the visitor registered from the login page. */
  kind: "invite" | "signup";
}

/** What the "Set your password" page shows for the invitation a teacher or a staff member got with their login (2026-11-26). */
export interface LoginInviteInfo {
  name: string;
  email: string;
  schoolName: string;
  expiresAt: string;
}

/** Why a session was ended for the user (shown on the sign-in page). */
/** "replaced": the same login was opened on another device (2026-12-28). */
export type SessionEndReason = "expired" | "disabled" | "suspended" | "reset" | "replaced";
