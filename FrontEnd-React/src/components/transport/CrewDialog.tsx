import { useState } from "react";
import { UserRoundCog } from "lucide-react";
import { useCreateCrewMutation, useUpdateCrewMutation } from "../../redux/api/transportApi";
import type { CrewBody, CrewMember, CrewRole } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { AppModal, ModalError } from "../ui/AppModal";
import { Button } from "../ui/Button";
import { Field } from "../ui/Field";
import { Input } from "../ui/Input";
import { LoginAccessBox } from "../logins/LoginAccessBox";
import { useCan } from "../../hooks/useCan";
import { useToast } from "../ui/toast-context";
import { fieldErrorsOf, mobileDigits, mobileProblem } from "../../utils/transport";

const bodyOf = (p: CrewMember | undefined, role: CrewRole): CrewBody =>
  p
    ? { name: p.name, role: p.role, mobile: p.mobile, email: p.email ?? p.appLogin.email ?? "", emergencyMobile: p.emergencyMobile ?? "", licenseNumber: p.licenseNumber ?? "", licenseExpiry: p.licenseExpiry ?? "", address: p.address ?? "", joiningDate: p.joiningDate ?? "" }
    : { name: "", role, mobile: "", email: "", emergencyMobile: "", licenseNumber: "", licenseExpiry: "", address: "", joiningDate: "" };

/**
 * Add a driver or an attendant, or change one. A driver asks for: name, mobile number, email, alternate number, driving licence, licence valid
 * till, joined on and address. An attendant asks the same without the licence.
 */
export function CrewDialog({ person, role = "driver", onClose, onAdded }: { person?: CrewMember; role?: CrewRole; onClose: () => void; onAdded?: (made: CrewMember) => void }) {
  const [form, setForm] = useState<CrewBody>(() => bodyOf(person, role));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [create, creating] = useCreateCrewMutation();
  const [update, updating] = useUpdateCrewMutation();
  const { push } = useToast();
  // A login is a staff record: only a person who may add staff gets the box (the server asks the same).
  const mayGiveLogin = useCan()("staff.add");
  const busy = creating.isLoading || updating.isLoading;
  const set = <K extends keyof CrewBody>(key: K, value: CrewBody[K]) => setForm((f) => ({ ...f, [key]: value }));
  const driver = form.role === "driver";
  // The email is the driver's login: once it is given (here, or on the staff record their app login belongs to) it is not changed.
  const emailGiven = !!(person && (person.email || person.appLogin.email));

  async function save() {
    setProblem(null);
    const local: Record<string, string> = {};
    if (!form.name.trim()) local.name = "Enter the name";
    const badMobile = mobileProblem("mobile number", form.mobile, true);
    if (badMobile) local.mobile = badMobile;
    const badAlternate = mobileProblem("alternate number", form.emergencyMobile, false);
    if (badAlternate) local.emergencyMobile = badAlternate;
    if (form.giveLogin && !form.email.trim()) local.email = "Enter the email: the login invitation is sent to it";
    else if (form.email.trim() && !/^\S+@\S+\.\S+$/.test(form.email.trim())) local.email = "Enter a valid email address";
    setErrors(local);
    if (Object.keys(local).length > 0) return;
    try {
      // An attendant has no licence.
      const body = driver ? form : { ...form, licenseNumber: "", licenseExpiry: "" };
      if (person) await update({ id: person.id, body }).unwrap();
      else {
        const made = await create(body).unwrap();
        onAdded?.(made.data);
        const invite = made.data.invite;
        if (invite) {
          push(invite.emailSent ? "success" : "error", invite.emailSent ? `Driver added. Invitation sent to ${invite.email}` : `Driver added, but the email to ${invite.email} could not be sent. Use Send again.`);
          return onClose();
        }
      }
      push("success", person ? "Saved" : driver ? "Driver added" : "Attendant added");
      onClose();
    } catch (err) {
      setErrors(fieldErrorsOf(err, getApiError));
      setProblem(getApiError(err)?.message ?? "Could not save. Please try again.");
    }
  }

  return (
    <AppModal
      title={person ? `Change ${person.name}` : driver ? "Add driver" : "Add attendant"}
      icon={UserRoundCog}
      size="lg"
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={() => void save()} loading={busy}>
            {person ? "Save" : "Add"}
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="crew-name" label="Name" error={errors.name}>
          <Input id="crew-name" value={form.name} onChange={(e) => set("name", e.target.value)} placeholder="Ramesh Yadav" maxLength={60} />
        </Field>
        <Field id="crew-mobile" label="Mobile number" error={errors.mobile}>
          <Input id="crew-mobile" type="tel" inputMode="numeric" autoComplete="off" value={form.mobile} onChange={(e) => set("mobile", mobileDigits(e.target.value))} placeholder="9876543210" />
        </Field>
        <Field id="crew-email" label="Email" optional={!form.giveLogin && !emailGiven} error={errors.email} hint={emailGiven ? "Once given, the email cannot be changed" : undefined}>
          <Input id="crew-email" type="email" value={form.email} onChange={(e) => set("email", e.target.value)} placeholder="ramesh@example.com" maxLength={120} disabled={emailGiven} />
        </Field>
        <Field id="crew-emergencyMobile" label="Alternate number" optional error={errors.emergencyMobile}>
          <Input id="crew-emergencyMobile" type="tel" inputMode="numeric" autoComplete="off" value={form.emergencyMobile} onChange={(e) => set("emergencyMobile", mobileDigits(e.target.value))} placeholder="9876543210" />
        </Field>
        {driver && (
          <>
            <Field id="crew-licenseNumber" label="Driving licence number" optional error={errors.licenseNumber}>
              <Input id="crew-licenseNumber" value={form.licenseNumber} onChange={(e) => set("licenseNumber", e.target.value.toUpperCase())} placeholder="MP09 20110012345" maxLength={25} />
            </Field>
            <Field id="crew-licenseExpiry" label="Licence valid till" optional error={errors.licenseExpiry}>
              <Input id="crew-licenseExpiry" type="date" value={form.licenseExpiry} onChange={(e) => set("licenseExpiry", e.target.value)} />
            </Field>
          </>
        )}
        <Field id="crew-joiningDate" label="Joined on" optional error={errors.joiningDate}>
          <Input id="crew-joiningDate" type="date" value={form.joiningDate} onChange={(e) => set("joiningDate", e.target.value)} />
        </Field>
        <Field id="crew-address" label="Address" optional error={errors.address}>
          <Input id="crew-address" value={form.address} onChange={(e) => set("address", e.target.value)} maxLength={200} />
        </Field>
        {!person && driver && mayGiveLogin && (
          <LoginAccessBox id="crew-giveLogin" className="w-fit sm:col-span-2" checked={!!form.giveLogin} onChange={(on) => set("giveLogin", on)} />
        )}
      </div>
      <ModalError message={problem} />
    </AppModal>
  );
}
