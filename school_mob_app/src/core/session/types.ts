/** The signed-in person as the API sends them (mirrors FrontEnd-React/src/types/auth.ts). */
export type UserRole =
  | 'super_admin'
  | 'school_admin'
  | 'principal'
  | 'accountant'
  | 'teacher'
  | 'receptionist'
  | 'management'
  | 'staff'
  | 'parent'
  | 'student';

export interface AuthUser {
  id: string;
  name: string;
  email: string | null;
  username: string | null;
  role: UserRole;
  roleLabel?: string | null;
  tenantId: string | null;
  permissions?: string[];
  schoolPermissions?: string[];
  holdsClass?: boolean;
  /** Answers change requests (docs/requests.md): the school admin, and the principal when the admin allows it. Never locked. */
  decidesRequests?: boolean;
}

/** A board or branch of the school. */
export interface SchoolSide {
  id: string;
  label: string;
}

export interface Tenant {
  id: string;
  name: string;
  isActive: boolean;
  approvalStatus: string;
  mediums?: SchoolSide[];
  /** Features the super admin switched off for this school. */
  disabledFeatures?: string[];
}

export interface Me {
  user: AuthUser;
  tenant: Tenant | null;
}
