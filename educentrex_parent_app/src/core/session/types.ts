/** The signed-in parent as the API sends them. */
export interface AuthUser {
  id: string;
  name: string;
  role: string;
  tenantId: string | null;
  /** What the school lets parents see (Permissions, kind Parent). */
  permissions?: string[];
}

export interface Tenant {
  id: string;
  name: string;
}

export interface Me {
  user: AuthUser;
  tenant: Tenant | null;
}

export interface Session extends Me {
  accessToken: string;
  refreshToken: string;
}

/** The parts of a child the school can switch off for parents. */
export type ParentRight =
  | 'calendar.view'
  | 'child.attendance'
  | 'child.timetable'
  | 'child.exams'
  | 'child.diary'
  | 'child.leave'
  | 'child.transport'
  | 'child.documents'
  | 'child.fees';

export const may = (user: AuthUser | null, right: ParentRight) =>
  !!user?.permissions?.includes(right);
