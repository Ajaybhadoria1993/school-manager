/**
 * A teacher's or a staff member's login from their row (the website's login card, 2026-11-26; the app 2026-12-28): Give login access (their
 * email, or one typed now, gets an invitation to choose a password), Resend invitation (a Pending login), Send password link (a login that
 * works), and for whoever has `logins.reset` Reset login (another email; the old password stops at once). The school never sets a password.
 */
import { authedApi } from '@/core/network/apiClient';
import type { AskSpec } from '@/shared/ui/AskWindow';
import type { RowAction } from '@/features/pages/types';

export interface PersonLogin {
  pending: boolean;
  isActive: boolean;
  email?: string | null;
}

type LoginAction = 'give' | 'resend' | 'reset' | 'restart';

const LABEL: Record<LoginAction, string> = {
  give: 'Give login access',
  resend: 'Resend invitation',
  reset: 'Send password link',
  restart: 'Reset login',
};

const TITLE: Record<LoginAction, (name: string) => string> = {
  give: name => `Give login access to ${name}`,
  resend: name => `Resend invitation to ${name}`,
  reset: name => `Send ${name} a password link`,
  restart: name => `Reset ${name}'s login`,
};

export const loginActionOf = (login: PersonLogin | null): LoginAction =>
  !login ? 'give' : login.pending ? 'resend' : 'reset';

/** Reset login: an open login whose password is set. */
export const canResetLogin = (login: PersonLogin | null) =>
  !!login && !login.pending && login.isActive;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface Invite {
  email: string;
  emailSent: boolean;
}

function askLogin(
  base: string,
  name: string,
  email: string | null,
  login: PersonLogin | null,
  action: LoginAction,
): AskSpec {
  const restart = action === 'restart';
  // The password is set: the email stays as it is (the server refuses another).
  const locked = !restart && !!login && !login.pending && !!email;
  return {
    title: TITLE[action](name),
    note: restart
      ? 'Their old password stops working and they are signed out at once. Their records stay.'
      : locked
      ? 'Their password is set: the login email cannot be changed'
      : undefined,
    start: { email: restart ? '' : email ?? '' },
    fields: () =>
      locked
        ? []
        : [
            {
              key: 'email',
              label: restart ? 'New email' : 'Email',
              kind: 'text',
              max: 254,
            },
          ],
    check: ({ text }) => {
      const typed = (locked ? email ?? '' : text.email).trim().toLowerCase();
      return {
        email: !typed
          ? 'Enter the email: the login invitation is sent to it'
          : !EMAIL.test(typed)
          ? 'Enter a valid email address'
          : undefined,
      };
    },
    send: async ({ text }) => {
      const typed = (locked ? email ?? '' : text.email).trim().toLowerCase();
      const res = await authedApi.post<{ data: { invite?: Invite } & Invite }>(
        `${base}/login${restart ? '/reset' : ''}`,
        { email: typed },
      );
      const invite = res.data.data.invite ?? res.data.data;
      if (invite && invite.emailSent === false) {
        throw new Error(
          `The email to ${invite.email} could not be sent. Use Resend invitation.`,
        );
      }
    },
    save: restart
      ? 'Reset login'
      : action === 'reset'
      ? 'Send link'
      : 'Send invitation',
    done: action === 'reset' ? 'Password link sent' : 'Invitation sent',
  };
}

/**
 * The login buttons of an opened row, as the website shows them: none for one who has left (their login is closed), and none on a teacher's
 * row for one who is on the Staff list without a teacher login (they sign in from Staff).
 */
export function loginActions(
  kind: 'teacher' | 'staff',
  person: {
    id: string;
    name: string;
    email: string | null;
    login: PersonLogin | null;
    active: boolean;
    onStaffOnly?: boolean;
  },
): RowAction[] {
  if (!person.active || person.onStaffOnly) {
    return [];
  }
  const base = `/staff/${kind === 'teacher' ? 'teachers' : 'members'}/${
    person.id
  }`;
  const main = loginActionOf(person.login);
  const edit = kind === 'teacher' ? 'teachers.edit' : 'staff.edit';
  return [
    {
      label: LABEL[main],
      icon: 'send',
      needs: [edit],
      ask: () => askLogin(base, person.name, person.email, person.login, main),
    },
    ...(canResetLogin(person.login)
      ? [
          {
            label: LABEL.restart,
            icon: 'lock' as const,
            needs: ['logins.reset'],
            ask: () =>
              askLogin(
                base,
                person.name,
                person.email,
                person.login,
                'restart',
              ),
          },
        ]
      : []),
  ];
}
