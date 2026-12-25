import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router";
import { UserRound } from "lucide-react";
import { useAuth } from "../../hooks/useAuth";
import { useNoReferrer } from "../../hooks/useNoReferrer";
import { useAcceptInviteMutation, useCheckInviteMutation } from "../../redux/api/authApi";
import { getApiError } from "../../utils/apiErrors";
import { PageSpinner } from "../../components/shared/PageSpinner";
import { postLoginPath } from "../../utils/postLoginPath";
import { isPasswordValid } from "../../utils/validators";
import { AuthShell } from "../../components/auth/AuthShell";
import { PasswordChecklist } from "../../components/auth/PasswordChecklist";
import { PasswordInput } from "../../components/auth/PasswordInput";
import { Button } from "../../components/ui/Button";
import { Field } from "../../components/ui/Field";
import { Input } from "../../components/ui/Input";
import { useToast } from "../../components/ui/toast-context";
import type { InviteInfo } from "../../types";
import { showFirstProblem } from "../../utils/showFirstProblem";

type LinkState =
  | { kind: "checking" }
  | { kind: "valid"; info: InviteInfo }
  | { kind: "problem"; code: string; message: string };

const PROBLEM_TITLES: Record<string, string> = {
  INVITE_EXPIRED: "This link has expired",
  ALREADY_REGISTERED: "This link was already used",
  SCHOOL_EXISTS: "That school name was just taken",
};

const LINK_CODES = [
  "INVITE_INVALID",
  "INVITE_EXPIRED",
  "ALREADY_REGISTERED",
  "SCHOOL_EXISTS",
];

function fieldErrors(details: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (Array.isArray(details)) {
    for (const d of details as { path?: string; message?: string }[]) {
      if (d.path && d.message && !out[d.path]) out[d.path] = d.message;
    }
  }
  return out;
}

/**
 * Where both email links land: the platform team's invitation, and the confirmation link sent to
 * someone who registered a school from the sign-in page. Either way the person chooses their name
 * and a password and is signed in as the school's administrator.
 */
export default function AcceptInvite() {
  useNoReferrer();
  const [searchParams] = useSearchParams();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { user, loading: authLoading, applySession, logout } = useAuth();
  const { push } = useToast();
  const [checkInvite] = useCheckInviteMutation();
  const [acceptInvite] = useAcceptInviteMutation();

  // Captured once, on the first render, before the address is cleaned below.
  const [token] = useState<string | null>(() => searchParams.get("token"));
  const [link, setLink] = useState<LinkState>({ kind: "checking" });
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // The one-time token should not linger in history, screenshots or a copied address.
  useEffect(() => {
    if (token) navigate(pathname, { replace: true });
  }, [token, pathname, navigate]);

  // Ask the server what this link is for.
  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    // POST, so the one-time token travels in the body and never lands in a server's access log.
    checkInvite({ token })
      .unwrap()
      .then((res) => !cancelled && setLink({ kind: "valid", info: res.data }))
      .catch((err) => {
        if (cancelled) return;
        const e = getApiError(err);
        setLink({
          kind: "problem",
          code: e?.code ?? "UNKNOWN",
          message: e?.message ?? "Something went wrong. Please try again.",
        });
      });
    return () => {
      cancelled = true;
    };
  }, [token, checkInvite]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!token) return;
    setFormError(null);
    const next: Record<string, string> = {};
    if (name.trim().length < 2) next.name = "Enter your full name.";
    if (!isPasswordValid(password))
      next.password = "The password does not meet all the requirements below.";
    if (password !== confirm) next.confirm = "The two passwords do not match.";
    setErrors(next);
    if (Object.keys(next).length > 0) {
      showFirstProblem();
      return;
    }

    setSubmitting(true);
    try {
      const res = await acceptInvite({ token, name: name.trim(), password }).unwrap();
      // If someone else was signed in on this browser (for example the platform owner trying the link),
      // end that session properly first, then continue as the new administrator.
      if (user) await logout({ redirect: false });
      applySession(res.data, false);
      push("success", "Your account is ready.");
      navigate(postLoginPath(res.data.user, res.data.tenant), { replace: true });
    } catch (err) {
      const apiErr = getApiError(err);
      if (apiErr?.code && LINK_CODES.includes(apiErr.code)) {
        setLink({
          kind: "problem",
          code: apiErr.code,
          message: apiErr.message,
        });
      } else if (apiErr?.code === "VALIDATION_ERROR") {
        const fromServer = fieldErrors(apiErr.details);
        setErrors({
          name: fromServer.name ?? "",
          password: fromServer.password ?? "",
        });
        setFormError(Object.keys(fromServer).length ? null : apiErr.message);
      } else {
        setFormError(
          apiErr?.message ?? "Something went wrong. Please try again.",
        );
      }
      setSubmitting(false);
    }
  }

  if (authLoading) return <PageSpinner />;

  if (!token) {
    return (
      <AuthShell title="This link doesn't work">
        <p className="login-subtitle text-center text-sm text-foreground-muted">
          The link is incomplete. Open the link from your email again, or
          register your school again to get a new one.
        </p>
      </AuthShell>
    );
  }

  if (link.kind === "checking") return <PageSpinner />;

  if (link.kind === "problem") {
    return (
      <AuthShell title={PROBLEM_TITLES[link.code] ?? "This link doesn't work"}>
        <div className="space-y-[var(--lp-block)] text-center">
          <p className="login-subtitle text-sm text-foreground-muted">{link.message}</p>
          {link.code === "ALREADY_REGISTERED" && (
            <Link to="/login" className="block">
              <Button size="lg" className="h-[var(--lp-btn)] w-full rounded-full text-lg">
                Go to sign in
              </Button>
            </Link>
          )}
          {(link.code === "SCHOOL_EXISTS" ||
            link.code === "INVITE_EXPIRED" ||
            link.code === "INVITE_INVALID") && (
            <Link to="/signup" className="block">
              <Button variant="outline" size="lg" className="h-[var(--lp-btn)] w-full rounded-full">
                Register your school again
              </Button>
            </Link>
          )}
        </div>
      </AuthShell>
    );
  }

  const info = link.info;
  const isSignup = info.kind === "signup";
  const mismatch = confirm.length > 0 && password !== confirm;

  return (
    <AuthShell
      title={isSignup ? "Confirm your email" : `Set up ${info.schoolName}`}
      subtitle={
        <>
          {isSignup && <span className="block font-semibold text-foreground">{info.schoolName}</span>}
          <span className="block break-all">{info.email}</span>
        </>
      }
      footer={
        <Link
          to="/login"
          className="font-semibold text-primary hover:underline"
        >
          Already have an account? Sign in
        </Link>
      }
    >
      {user && (
        <p
          role="status"
          className="login-notice mb-[var(--lp-gap)] rounded-xl bg-info-soft px-3 py-2 text-center text-sm text-info"
        >
          You are signed in as {user.email}. Creating this account will sign you
          out of that one.
        </p>
      )}

      <form onSubmit={onSubmit} className="space-y-[var(--lp-gap)]" noValidate>
        {/* Not shown (the email is under the title): the browser's password manager reads which login the password is for. */}
        <input type="email" aria-label="Email" value={info.email} readOnly tabIndex={-1} autoComplete="username" className="sr-only" />
        <Field
          id="name"
          label="Your full name"
          hideLabel
          error={errors.name || undefined}
        >
          <Input
            icon={UserRound}
            id="name"
            placeholder="Your full name"
            autoComplete="name"
            required
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            aria-invalid={!!errors.name}
            className="h-[var(--lp-field)]"
          />
        </Field>

        <div>
          <Field
            id="password"
            label="Password"
            hideLabel
            error={errors.password || undefined}
          >
            <PasswordInput
              id="password"
              placeholder="Password"
              autoComplete="new-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              aria-invalid={!!errors.password}
              className="h-[var(--lp-field)]"
            />
          </Field>
          <PasswordChecklist password={password} />
        </div>

        <Field
          id="confirm"
          label="Confirm password"
          hideLabel
          error={
            mismatch || errors.confirm
              ? "The passwords do not match."
              : undefined
          }
        >
          <PasswordInput
            id="confirm"
            placeholder="Confirm password"
            autoComplete="new-password"
            required
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            aria-invalid={mismatch || !!errors.confirm}
            className="h-[var(--lp-field)]"
          />
        </Field>

        {formError && (
          <p
            role="alert"
            className="login-notice rounded-xl bg-danger-soft px-3 py-2 text-center text-sm text-danger"
          >
            {formError}
          </p>
        )}

        <Button
          type="submit"
          size="lg"
          className="h-[var(--lp-btn)] w-full rounded-full text-lg"
          loading={submitting}
        >
          Create my account
        </Button>
      </form>
    </AuthShell>
  );
}
