import { SCHOOL_TYPES, STATES } from "../../constants/schoolOptions";
import { SchoolLocation } from "../location/SchoolLocation";
import { SIDE_GRID } from "../students/form/formGrid";
import type { ProfileDraft } from "../../utils/schoolProfile";
import { Field } from "../ui/Field";
import { Input } from "../ui/Input";
import { Select } from "../ui/Select";

/** The boxes every branch has: where it is and how to reach it. */
export interface AddressDraft {
  addressLine1: string;
  addressLine2: string;
  city: string;
  state: string;
  district: string;
  division: string;
  pincode: string;
  /** The map pin as text; "" or absent when none. */
  latitude?: string;
  longitude?: string;
  schoolPhone: string;
  schoolEmail: string;
  website: string;
}

/**
 * "Address and contact": the school's (its first branch's), or another branch's. `idPrefix` keeps two forms' boxes apart. A school with more
 * than one branch also names the branch here (`withBranchName`), and another branch has its own UDISE+ code (`withUdise`).
 */
export function AddressContactFields<T extends AddressDraft & { branchName?: string; udiseCode?: string }>({
  draft,
  setDraft,
  idPrefix = "school-profile",
  title = "Address and contact",
  withBranchName = false,
  withUdise = false,
  errors = {},
}: {
  draft: T;
  setDraft: (next: T) => void;
  idPrefix?: string;
  title?: string;
  withBranchName?: boolean;
  withUdise?: boolean;
  /** Messages from the server, by the name of the box ("branchName", "city"). */
  errors?: Record<string, string>;
}) {
  const id = (box: string) => `${idPrefix}-${box}`;
  const set = (patch: Partial<T>) => setDraft({ ...draft, ...patch });
  return (
    <section className="space-y-3">
      <h3 className="text-sm font-bold text-foreground">{title}</h3>
      <SchoolLocation id={id("location")} values={draft} onPatch={(patch) => set(patch as Partial<T>)}>
        <div className={SIDE_GRID}>
          {withBranchName && (
            <Field id={id("branch-name")} label="Branch name" optional error={errors.branchName} className="col-span-full">
              <Input id={id("branch-name")} value={draft.branchName ?? ""} onChange={(e) => set({ branchName: e.target.value } as Partial<T>)} minLength={2} maxLength={80} aria-invalid={!!errors.branchName} />
            </Field>
          )}
          <Field id={id("address1")} label="Address line 1" error={errors.addressLine1} className="col-span-full">
            <Input id={id("address1")} value={draft.addressLine1} onChange={(e) => set({ addressLine1: e.target.value } as Partial<T>)} required maxLength={200} />
          </Field>
          <Field id={id("address2")} label="Address line 2" optional className="col-span-full">
            <Input id={id("address2")} value={draft.addressLine2} onChange={(e) => set({ addressLine2: e.target.value } as Partial<T>)} maxLength={200} />
          </Field>
          <Field id={id("city")} label="City" error={errors.city}>
            <Input id={id("city")} value={draft.city} onChange={(e) => set({ city: e.target.value } as Partial<T>)} required maxLength={80} />
          </Field>
          <Field id={id("state")} label="State or union territory" error={errors.state}>
            <Select id={id("state")} value={draft.state} options={STATES} onChange={(state) => set({ state } as Partial<T>)} placeholder="Choose state" />
          </Field>
          <Field id={id("district")} label="District" error={errors.district}>
            <Input id={id("district")} value={draft.district} onChange={(e) => set({ district: e.target.value } as Partial<T>)} required maxLength={80} />
          </Field>
          <Field id={id("division")} label="Division" error={errors.division}>
            <Input id={id("division")} value={draft.division} onChange={(e) => set({ division: e.target.value } as Partial<T>)} required minLength={2} maxLength={80} aria-invalid={!!errors.division} />
          </Field>
          <Field id={id("pincode")} label="PIN code" error={errors.pincode}>
            <Input id={id("pincode")} value={draft.pincode} onChange={(e) => set({ pincode: e.target.value } as Partial<T>)} required inputMode="numeric" pattern="[0-9]{6}" maxLength={6} />
          </Field>
          <Field id={id("phone")} label={withBranchName ? "Branch phone" : "School phone"} error={errors.schoolPhone}>
            <Input id={id("phone")} type="tel" value={draft.schoolPhone} onChange={(e) => set({ schoolPhone: e.target.value } as Partial<T>)} required />
          </Field>
          {/* One email for the whole school, every branch of it: the one it signed up with. Shown, never changed. */}
          <Field id={id("email")} label="School email" error={errors.schoolEmail} hint="The email you signed up with. It cannot be changed.">
            <Input id={id("email")} type="email" value={draft.schoolEmail} disabled readOnly />
          </Field>
          <Field id={id("website")} label="Website" optional error={errors.website} className={withUdise ? undefined : "col-span-full"}>
            <Input id={id("website")} type="url" value={draft.website} onChange={(e) => set({ website: e.target.value } as Partial<T>)} placeholder="https://school.in" maxLength={200} />
          </Field>
          {withUdise && (
            <Field id={id("udise")} label="UDISE+ code" optional error={errors.udiseCode}>
              <Input id={id("udise")} value={draft.udiseCode ?? ""} onChange={(e) => set({ udiseCode: e.target.value } as Partial<T>)} inputMode="numeric" pattern="[0-9]{11}" maxLength={11} />
            </Field>
          )}
        </div>
      </SchoolLocation>
    </section>
  );
}

/**
 * The boxes of an approved school's details (name, type, address, contact): the School Details window and Settings > School details. The
 * `<form>` and its Save button are the page's. `branchTitle`: the school has more than one branch, and these are its first branch's.
 */
export function SchoolProfileFields({ draft, setDraft, branchTitle }: { draft: ProfileDraft; setDraft: (next: ProfileDraft) => void; branchTitle?: boolean }) {
  return (
    <>
      <section className="space-y-3">
        <h3 className="text-sm font-bold text-foreground">School information</h3>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="school-profile-name" label="School name">
            <Input id="school-profile-name" value={draft.schoolName} onChange={(e) => setDraft({ ...draft, schoolName: e.target.value })} required maxLength={150} />
          </Field>
          <Field id="school-profile-type" label="School type">
            <Select id="school-profile-type" value={draft.schoolType} options={SCHOOL_TYPES} onChange={(schoolType) => setDraft({ ...draft, schoolType })} placeholder="Choose school type" />
          </Field>
          <Field id="school-profile-students" label="Approx. students">
            <Input id="school-profile-students" value={draft.approxStudents} onChange={(e) => setDraft({ ...draft, approxStudents: e.target.value.replace(/\D/g, "").slice(0, 5) })} inputMode="numeric" maxLength={5} required />
          </Field>
          <Field id="school-profile-udise" label={branchTitle ? "UDISE+ code (this branch)" : "UDISE+ code"} optional>
            <Input id="school-profile-udise" value={draft.udiseCode} onChange={(e) => setDraft({ ...draft, udiseCode: e.target.value })} inputMode="numeric" pattern="[0-9]{11}" maxLength={11} />
          </Field>
          <Field id="school-profile-established" label="Established year" optional>
            <Input id="school-profile-established" type="number" min={1800} max={new Date().getFullYear()} value={draft.establishedYear} onChange={(e) => setDraft({ ...draft, establishedYear: e.target.value })} />
          </Field>
        </div>
      </section>
      <AddressContactFields draft={draft} setDraft={setDraft} withBranchName={branchTitle} />
    </>
  );
}
