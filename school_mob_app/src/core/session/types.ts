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
  /** Only in a school with more than one branch. */
  branch?: { key: string; name: string; address: string };
}

export interface Tenant {
  id: string;
  name: string;
  isActive: boolean;
  approvalStatus: string;
  mediums?: SchoolSide[];
  /** Features the super admin switched off for this school. */
  disabledFeatures?: string[];
  /** Only for whoever pays the subscription (maySubscribe) of an approved school: how it stands (backend SubscriptionService.forSession). */
  subscription?: SessionSubscription;
}

/** Where the school's subscription stands; it only warns, nothing is switched off (docs/subscription.md). */
export interface SessionSubscription {
  state: 'free' | 'paid' | 'due';
  plan: 'free' | 'monthly' | 'yearly';
  validTill: string;
  /** Below 0 once the time is over. */
  daysLeft: number;
  /** The last days of the free or paid time, or after it: the bar shows. */
  warn: boolean;
  /** Students added after a yearly plan, not paid for yet: 15 days to pay from the day they came, then `overdue`. */
  extra?: { students: number; amount: number; payBy: string; overdue: boolean };
}

export interface Me {
  user: AuthUser;
  tenant: Tenant | null;
}
