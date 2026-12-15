import { useState } from "react";
import { Smartphone } from "lucide-react";
import { useCreateStaffMemberMutation, useGiveStaffLoginMutation } from "../../redux/api/staffApi";
import { transportApi } from "../../redux/api/transportApi";
import { useAppDispatch } from "../../redux/hooks";
import type { CrewMember } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { fieldErrorsOf } from "../../utils/transport";
import { AppModal, ModalError } from "../ui/AppModal";
import { Button } from "../ui/Button";
import { Field } from "../ui/Field";
import { Input } from "../ui/Input";
import { useToast } from "../ui/toast-context";

/**
 * A driver signs in to the EduCentrex app like any staff member: their email is the login, with an invitation to choose a password. This
 * makes the staff record (post Driver, the same mobile number) if there is none, or gives the one there is its login.
 */
export function AppLoginDialog({ person, onClose }: { person: CrewMember; onClose: () => void }) {
  const [email, setEmail] = useState(person.appLogin.email ?? person.email ?? "");
  // The email the school gave is the login: it is not changed.
  const locked = !!(person.appLogin.email ?? person.email);
  const [error, setError] = useState<string | undefined>();
  const [problem, setProblem] = useState<string | null>(null);
  const [create, creating] = useCreateStaffMemberMutation();
  const [give, giving] = useGiveStaffLoginMutation();
  const dispatch = useAppDispatch();
  const { push } = useToast();
  const busy = creating.isLoading || giving.isLoading;

  async function save() {
    setProblem(null);
    const address = email.trim();
    if (!/^\S+@\S+\.\S+$/.test(address)) return setError("Enter the email: the login invitation is sent to it");
    setError(undefined);
    try {
      const { staffId } = person.appLogin;
      if (staffId) await give({ id: staffId, email: address }).unwrap();
      else await create({ name: person.name, role: "driver", mobile: person.mobile, email: address, giveLogin: true }).unwrap();
      dispatch(transportApi.util.invalidateTags(["Transport"]));
      push("success", `Invitation sent to ${address}`);
      onClose();
    } catch (err) {
      setError(fieldErrorsOf(err, getApiError).email);
      setProblem(getApiError(err)?.message ?? "Could not send the invitation. Please try again.");
    }
  }

  return (
    <AppModal
      title={`App login for ${person.name}`}
      icon={Smartphone}
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={() => void save()} loading={busy}>
            Send invitation
          </Button>
        </>
      }
    >
      <p className="text-sm text-foreground-muted">
        The driver chooses a password from the invitation, then signs in to the EduCentrex app and sees their bus, route and Start trip.
      </p>
      <Field id="app-login-email" label="Email" error={error} hint={locked ? "Once given, the email cannot be changed" : "The driver's own email"}>
        <Input id="app-login-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="ramesh@example.com" maxLength={120} disabled={locked} />
      </Field>
      <ModalError message={problem} />
    </AppModal>
  );
}
