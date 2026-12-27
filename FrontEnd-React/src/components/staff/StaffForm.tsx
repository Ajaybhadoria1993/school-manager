import { useState } from "react";
import { Briefcase, Hash, Home, Mail, Phone, UserRound } from "lucide-react";
import { useGetRoleChoicesQuery } from "../../redux/api/permissionsApi";
import { useGetLeaderOptionsQuery } from "../../redux/api/staffApi";
import { LEADER_ROLES, MAX_ROLE_OTHER, NON_TEACHING_ROLES, ROLES_KEEPING_THEIR_LOGIN, STAFF_ROLES } from "../../constants/staffMembers";
import { STATES } from "../../constants/schoolOptions";
import { DEFAULT_STAFF_RULES, type StaffDetailKey, type StaffFieldRules } from "../../constants/staffFields";
import { EMAIL_LOCKED_HINT } from "../../utils/loginAccess";
import { TEACHER_LIMITS } from "../../constants/teachers";
import { namedRoleKey, staffFieldId, tickedAccess, tickedSubscription, type StaffFormKey, type StaffFormValues, type StaffProblems } from "../../utils/staffMembers";
import { birthDateRange, joiningShortcuts, latestJoiningDate, onlyDigits } from "../../utils/teachers";
import { ageOn, ageText, mobileDigits, todayInIndia } from "../../utils/students";
import type { StaffMember } from "../../types";
import { LoginAccessBox } from "../logins/LoginAccessBox";
import { LeaderAccess } from "./LeaderAccess";
import { SubjectChips } from "../teachers/SubjectChips";
import { FormCard } from "../students/form/FormCard";
import { ChipPicker } from "../ui/ChipPicker";
import { DateBox } from "../ui/DateBox";
import { Field } from "../ui/Field";
import { Input } from "../ui/Input";
import { Select } from "../ui/Select";
import { Switch } from "../ui/Switch";

/** Three boxes to a row on a laptop, two on a tablet, one on a phone. */
const GRID = "grid gap-x-5 gap-y-4 sm:grid-cols-2 lg:grid-cols-3";
const GENDERS = ["Male", "Female", "Other"] as const;

type TextKey = Exclude<StaffFormKey, "gender" | "role" | "state" | "dateOfBirth" | "joiningDate" | "alsoTeacher" | "subjectIds" | "giveLogin" | "access" | "subscription">;

/**
 * The boxes of a staff member in cards, in the order the school asked for (2026-11-08): the person (name, date of birth with the age it
 * makes, gender, mobile, the email and, when a person is added, **Give login access** (2026-11-26: ticked, the email is needed and becomes
 * their login, with an invitation to choose a password; the school makes no username or password)), the address, the role (the role, the
 * name of a role of the school's own for Other, whether they also teach and what, the designation, the employee code and the joining date).
 * `editing`: no login access box (the Staff list gives it). `teachingLocked`: whoever looks is not the main
 * admin, so *Also a teacher* stays as it is. `lockedEmail`: their login's password is set, so the email box is off. A box says what is
 * wrong under it once `errors` has a message for it; nothing is sent from here. `rules`: what the school asks (Staff > Manage fields): a
 * detail it does not ask has no box, a mandatory one has the star; `ownCard` is the card of the school's own fields.
 */
export function StaffForm({
  values,
  errors,
  onChange,
  onReveal,
  editing = false,
  teachingLocked = false,
  lockedEmail = false,
  photo,
  afterLogin,
  saved,
  rules = DEFAULT_STAFF_RULES,
  ownCard,
}: {
  values: StaffFormValues;
  errors: StaffProblems;
  onChange: <K extends StaffFormKey>(key: K, value: StaffFormValues[K]) => void;
  /** A box was left: its message may show. */
  onReveal: (key: StaffFormKey) => void;
  editing?: boolean;
  teachingLocked?: boolean;
  lockedEmail?: boolean;
  /** The person's photo, at the top of the first card. */
  photo?: React.ReactNode;
  /** Under "Give login access" (Add staff: the other boards the person works in). */
  afterLogin?: React.ReactNode;
  /** The person being changed, as they are saved: their role, access and email. */
  saved?: Pick<StaffMember, "role" | "access" | "email">;
  rules?: StaffFieldRules;
  ownCard?: React.ReactNode;
}) {
  // The roles the school named (made on Permissions > New role, or typed under Other before), offered before Other (2026-11-26). Chosen, it is sent
  // as Other with its name. Choosing Other itself opens the Role name box to write a new one (and keeps it open while a name is typed).
  const named = useGetRoleChoicesQuery().data?.data.items ?? [];
  const [writing, setWriting] = useState(false);
  const pickedNamed = values.role === "other" && !writing ? named.find((r) => r.key === namedRoleKey(values.roleOther)) : undefined;
  const role = pickedNamed ? undefined : STAFF_ROLES.find((r) => r.key === values.role);
  // The people who run the school are offered only to someone above them (the one the person has stays in the list).
  const leaders = useGetLeaderOptionsQuery().data?.data;
  const mayAdd = (key: string) => !LEADER_ROLES.includes(key) || key === saved?.role || !!leaders?.roles.some((r) => r.key === key);
  const access = leaders?.roles.some((r) => r.key === values.role) ? leaders : null;
  const ticked = access ? tickedAccess(values, access, saved) : [];
  // With everything ticked they have the login of their role; with their own list they sign in as staff (or as a teacher, if they teach).
  const ownList = !!access && !(access.full && access.groups.every((g) => g.items.every((i) => ticked.includes(i.key))));
  const usual = STAFF_ROLES.filter((r) => r.key !== "other" && mayAdd(r.key)).map((r) => ({ value: r.key, label: r.label }));
  const otherRole = STAFF_ROLES.find((r) => r.key === "other")!;
  const roleOptions = [...usual, ...named.map((r) => ({ value: r.key, label: r.label })), { value: otherRole.key, label: otherRole.label }];
  const chooseRole = (next: string) => {
    const choice = named.find((r) => r.key === next);
    if (choice) {
      setWriting(false);
      onChange("role", "other");
      onChange("roleOther", choice.label);
      return;
    }
    // A post that does not teach (a driver, a peon...) cannot also be a teacher: the switch goes off with its subjects (2026-12-27, owner).
    if (NON_TEACHING_ROLES.includes(next) && values.alsoTeacher && !teachingLocked) {
      onChange("alsoTeacher", false);
      onChange("subjectIds", []);
    }
    // Other: a new name is written (one of the school's own roles is in the list).
    if (next === "other") {
      setWriting(true);
      if (pickedNamed) onChange("roleOther", "");
    }
    onChange("role", next);
  };
  const asked = (key: StaffDetailKey) => rules[key] !== "hidden";
  const optional = (key: StaffDetailKey) => rules[key] !== "required";
  // A login is the email: its box stays while a login is being given, and for someone who has an email already.
  const loginEmail = !editing && values.giveLogin;
  const born = birthDateRange(todayInIndia());
  const age = /^\d{4}-\d{2}-\d{2}$/.test(values.dateOfBirth) ? ageOn(values.dateOfBirth, todayInIndia()) : null;
  const text = (key: TextKey, keep?: (typed: string) => string) => ({
    id: staffFieldId(key),
    value: values[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => onChange(key, (keep ? keep(e.target.value) : e.target.value) as never),
    onBlur: () => onReveal(key),
    "aria-invalid": errors[key] !== undefined ? true : undefined,
    "aria-describedby": errors[key] !== undefined ? `${staffFieldId(key)}-error` : undefined,
  });

  return (
    <>
      <FormCard index={0} icon={UserRound} tone="primary" title="Staff member">
        {photo && <div className="mb-5">{photo}</div>}
        <div className={GRID}>
          <Field id={staffFieldId("name")} label="Name" error={errors.name}>
            <Input {...text("name")} maxLength={TEACHER_LIMITS.name} autoComplete="off" placeholder="For example Asha Rao" />
          </Field>
          {asked("dateOfBirth") && (
          <Field id={staffFieldId("dateOfBirth")} label="Date of birth" optional={optional("dateOfBirth")} error={errors.dateOfBirth}>
            <DateBox
              id={staffFieldId("dateOfBirth")}
              label="Date of birth"
              value={values.dateOfBirth}
              onChange={(day) => onChange("dateOfBirth", day)}
              onBlur={() => onReveal("dateOfBirth")}
              min={born.min}
              max={born.max}
              invalid={errors.dateOfBirth !== undefined}
            />
            {age !== null && age >= 0 && <p className="mt-1.5 text-xs font-medium text-foreground-muted">{ageText(values.dateOfBirth)}</p>}
          </Field>
          )}
          {asked("gender") && (
          <Field id={staffFieldId("gender")} label="Gender" optional={optional("gender")} error={errors.gender}>
            <ChipPicker label="Gender" value={values.gender} options={GENDERS.map((g) => ({ value: g, label: g }))} onChange={(g) => onChange("gender", g as StaffFormValues["gender"])} />
          </Field>
          )}
          {asked("mobile") && (
          <Field id={staffFieldId("mobile")} label="Mobile number" optional={optional("mobile")} error={errors.mobile}>
            <Input {...text("mobile", mobileDigits)} icon={Phone} prefix="+91" type="tel" inputMode="numeric" autoComplete="off" placeholder="98765 43210" />
          </Field>
          )}
          {(asked("email") || loginEmail || (editing && !!saved?.email)) && (
          <Field id={staffFieldId("email")} label="Email" optional={!loginEmail && optional("email")} error={errors.email} hint={lockedEmail ? EMAIL_LOCKED_HINT : undefined}>
            <Input {...text("email")} icon={Mail} type="email" autoComplete="off" placeholder="asha@school.example" disabled={lockedEmail} />
          </Field>
          )}
        </div>
        {!editing && <LoginAccessBox id={staffFieldId("giveLogin")} className="mt-5 w-fit" checked={values.giveLogin} onChange={(on) => onChange("giveLogin", on)} />}
        {afterLogin}
      </FormCard>

      {(asked("address") || asked("city") || asked("state") || asked("pincode")) && (
      <FormCard index={1} icon={Home} tone="success" title="Address">
        <div className={GRID}>
          {asked("address") && (
          <Field id={staffFieldId("addressLine1")} label="Address" optional={optional("address")} error={errors.addressLine1} className="sm:col-span-2 lg:col-span-3">
            <Input {...text("addressLine1")} maxLength={200} autoComplete="off" placeholder="House, street and area" />
          </Field>
          )}
          {asked("city") && (
          <Field id={staffFieldId("city")} label="City or village" optional={optional("city")} error={errors.city}>
            <Input {...text("city")} maxLength={80} autoComplete="off" />
          </Field>
          )}
          {asked("state") && (
          <Field id={staffFieldId("state")} label="State" optional={optional("state")} error={errors.state}>
            <Select id={staffFieldId("state")} value={values.state} options={STATES} placeholder="Choose the state" onChange={(s) => onChange("state", s)} />
          </Field>
          )}
          {asked("pincode") && (
          <Field id={staffFieldId("pincode")} label="PIN code" optional={optional("pincode")} error={errors.pincode}>
            <Input {...text("pincode", onlyDigits(6))} inputMode="numeric" autoComplete="off" placeholder="462001" />
          </Field>
          )}
        </div>
      </FormCard>
      )}

      <FormCard index={2} icon={Briefcase} tone="navy" title="Role">
        <div className={GRID}>
          <Field id={staffFieldId("role")} label="Role" error={errors.role}>
            <Select
              id={staffFieldId("role")}
              value={pickedNamed ? pickedNamed.key : values.role}
              placeholder="Choose the role"
              invalid={errors.role !== undefined}
              options={roleOptions}
              onChange={chooseRole}
            />
          </Field>
          {values.role === "other" && !pickedNamed && (
            <Field id={staffFieldId("roleOther")} label="Role name" error={errors.roleOther}>
              <Input {...text("roleOther")} maxLength={MAX_ROLE_OTHER + 10} autoComplete="off" placeholder="For example Lab technician" />
            </Field>
          )}
        </div>
        {role && <p className="mt-3 text-sm text-foreground-muted">{role.description}</p>}

        {/* Only for staff who can teach: not for a driver, guard, peon or housekeeping (still shown while it is on, to switch it off). */}
        {(!NON_TEACHING_ROLES.includes(values.role) || values.alsoTeacher) && (
        <div className="mt-5 space-y-3">
          <Switch checked={values.alsoTeacher} disabled={teachingLocked} onChange={(on) => onChange("alsoTeacher", on)}>
            Also a teacher
          </Switch>
          {errors.alsoTeacher && (
            <p role="alert" className="text-xs font-medium text-danger">
              {errors.alsoTeacher}
            </p>
          )}
          {values.alsoTeacher && (
            <div>
              <p className="mb-2 text-sm font-semibold text-foreground">
                Subjects they teach <span className="font-normal text-foreground-muted">(optional)</span>
              </p>
              <SubjectChips value={values.subjectIds} onChange={(ids) => onChange("subjectIds", ids)} />
              {errors.subjectIds && (
                <p role="alert" className="mt-1.5 text-xs font-medium text-danger">
                  {errors.subjectIds}
                </p>
              )}
              {role && !ownList && ROLES_KEEPING_THEIR_LOGIN.includes(role.key) && (
                <p className="mt-2 text-sm text-foreground-muted">
                  A {role.label} keeps the {role.label} login. They are added to Teachers, so classes and periods can be given to them.
                </p>
              )}
            </div>
          )}
        </div>
        )}

        <div className={`${GRID} mt-5`}>
          {asked("designation") && (
          <Field id={staffFieldId("designation")} label="Designation" optional={optional("designation")} error={errors.designation}>
            <Input {...text("designation")} maxLength={TEACHER_LIMITS.designation} autoComplete="off" placeholder="For example Front desk" />
          </Field>
          )}
          {asked("employeeCode") && (
          <Field id={staffFieldId("employeeCode")} label="Employee code" optional={optional("employeeCode")} error={errors.employeeCode}>
            <Input {...text("employeeCode")} icon={Hash} maxLength={TEACHER_LIMITS.employeeCode} autoComplete="off" placeholder="S-014" />
          </Field>
          )}
          {asked("joiningDate") && (
          <Field id={staffFieldId("joiningDate")} label="Joining date" optional={optional("joiningDate")} error={errors.joiningDate}>
            <DateBox
              id={staffFieldId("joiningDate")}
              label="Joining date"
              value={values.joiningDate}
              onChange={(day) => onChange("joiningDate", day)}
              onBlur={() => onReveal("joiningDate")}
              min="1960-01-01"
              max={latestJoiningDate()}
              invalid={errors.joiningDate !== undefined}
              shortcuts={joiningShortcuts(todayInIndia())}
            />
          </Field>
          )}
        </div>
      </FormCard>

      {ownCard}

      {access && (
        <LeaderAccess
          options={access}
          ticked={ticked}
          onChange={(next) => onChange("access", next)}
          subscription={tickedSubscription(values, saved)}
          onSubscription={(on) => onChange("subscription", on)}
        />
      )}
    </>
  );
}
