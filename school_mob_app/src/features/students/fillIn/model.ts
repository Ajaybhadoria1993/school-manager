/**
 * "Fill in" on the phone (2026-12-17): a student who came from a bulk upload lacks details. The student's page lists them (`missing`, the
 * website's own words, computed by the server); this turns that list into the boxes to ask, checks them in the server's words and
 * builds what is sent: one change for the student, one for each parent who lacks a number or an occupation, and one new parent.
 * The same as the website (FrontEnd-React: students/detail/MissingDetailsCard, AddParentDialog and the edit sidebar).
 */
import type { CustomFieldDef } from '../admit/model';
import { BLOOD_GROUPS, CATEGORIES, GENDERS, STATES } from '../admit/model';

export type FillKind = 'text' | 'choice' | 'date';

export interface FillBox {
  key: string;
  label: string;
  kind: FillKind;
  options?: string[];
  /** The relation of a parent who is added with no choice (the mother or the father the student lacks). */
  relation?: string;
}

export interface FillGuardian {
  id: string;
  name: string;
  relation: string;
  mobile: string | null;
  occupation?: string | null;
}

/** What the page needs of a student to ask for the rest. */
export interface FillStudent {
  id: string;
  gender: string | null;
  dateOfBirth: string | null;
  address: {
    line1: string | null;
    line2: string | null;
    city: string | null;
    state: string | null;
    pincode: string | null;
  };
  previousSchool: {
    name: string;
    lastClass: string | null;
    tcNumber: string | null;
    tcDate?: string | null;
  } | null;
  guardians: FillGuardian[];
}

export type FillValues = Record<string, string>;

/** What is sent: one change for the student (or none), a change for each parent, and a new parent (or none). */
export interface FillRequests {
  patch: Record<string, unknown> | null;
  guardians: { id: string; body: { mobile?: string; occupation?: string } }[];
  add: { name: string; relation: string; mobile?: string } | null;
  /** The roll number (a change of the student's place, not of the student): when it was filled. */
  roll?: number;
}

/** Nothing was filled: no change of the student, no parent, no new parent and no roll number. */
export function nothingToSend(sent: FillRequests): boolean {
  return !sent.patch && sent.guardians.length === 0 && !sent.add && sent.roll === undefined;
}

/** The boxes of a student's own, in the order the website's form has them: the label the server lists, the box it asks. */
const OWN: { label: string; key: string; kind: FillKind; options?: string[] }[] = [
  { label: 'Last name', key: 'lastName', kind: 'text' },
  { label: 'Gender', key: 'gender', kind: 'choice', options: [...GENDERS] },
  { label: 'Date of birth', key: 'dateOfBirth', kind: 'date' },
  { label: 'Roll number', key: 'rollNumber', kind: 'text' },
  { label: 'Category', key: 'category', kind: 'choice', options: CATEGORIES },
  { label: 'Blood group', key: 'bloodGroup', kind: 'choice', options: BLOOD_GROUPS },
  { label: 'House and street', key: 'address.line1', kind: 'text' },
  { label: 'Area or landmark', key: 'address.line2', kind: 'text' },
  { label: 'City or village', key: 'address.city', kind: 'text' },
  { label: 'State', key: 'address.state', kind: 'choice', options: STATES },
  { label: 'PIN code', key: 'address.pincode', kind: 'text' },
  { label: 'Previous school', key: 'previous.name', kind: 'text' },
  { label: 'Last class there', key: 'previous.lastClass', kind: 'text' },
  { label: 'TC number', key: 'previous.tcNumber', kind: 'text' },
];

const MOBILE = /^[6-9]\d{9}$/;
const MOBILE_MESSAGE = 'Enter a 10-digit mobile number starting with 6, 7, 8 or 9';

/** The boxes to ask for what the student lacks (`missing`: the server's list). A detail this does not know is left for the website. */
export function boxesFor(
  missing: string[],
  student: FillStudent,
  customFields: CustomFieldDef[],
): FillBox[] {
  const lacks = new Set(missing);
  const boxes: FillBox[] = OWN.filter(o => lacks.has(o.label)).map(o => ({
    key: o.key,
    label: o.label,
    kind: o.kind,
    ...(o.options ? { options: o.options } : {}),
  }));
  // A TC number or a last class means nothing without the school it came from.
  const asksPrevious = boxes.some(b => b.key === 'previous.lastClass' || b.key === 'previous.tcNumber');
  if (asksPrevious && !student.previousSchool?.name && !boxes.some(b => b.key === 'previous.name')) {
    const at = boxes.findIndex(b => b.key === 'previous.lastClass' || b.key === 'previous.tcNumber');
    boxes.splice(at, 0, { key: 'previous.name', label: 'Previous school', kind: 'text' });
  }

  const gs = student.guardians;
  if (lacks.has("Parent's mobile number")) {
    for (const g of gs) {
      if (!g.mobile) boxes.push({ key: `g.${g.id}.mobile`, label: `${g.name}'s mobile number`, kind: 'text' });
    }
  }
  if (lacks.has("Parent's occupation")) {
    for (const g of gs) {
      if ((g.relation === 'Father' || g.relation === 'Mother') && !g.occupation) {
        boxes.push({ key: `g.${g.id}.occupation`, label: `${g.name}'s occupation`, kind: 'text' });
      }
    }
  }
  if (gs.length === 0 && (lacks.has("Parent's name") || lacks.has('Father and mother'))) {
    boxes.push({ key: 'add.relation', label: 'Relation', kind: 'choice', options: ['Father', 'Mother'] });
    boxes.push({ key: 'add.name', label: "Parent's name", kind: 'text' });
    boxes.push({ key: 'add.mobile', label: "Parent's mobile number", kind: 'text' });
  } else if (gs.length > 0 && lacks.has('Father and mother')) {
    const relation = gs.some(g => g.relation === 'Father') ? 'Mother' : 'Father';
    boxes.push({ key: 'add.name', label: `${relation}'s name`, kind: 'text', relation });
    boxes.push({ key: 'add.mobile', label: `${relation}'s mobile number`, kind: 'text', relation });
  }

  for (const f of customFields) {
    if (!lacks.has(f.label) || f.type === 'yesNo') continue;
    boxes.push({
      key: `custom.${f.key}`,
      label: f.label,
      kind: f.type === 'choice' ? 'choice' : f.type === 'date' ? 'date' : 'text',
      ...(f.type === 'choice' ? { options: f.options } : {}),
    });
  }
  return boxes;
}

const filled = (values: FillValues, key: string) => (values[key] ?? '').trim();

/** What is wrong with the boxes, in the website's words, by box key. Nothing is wrong with a box left empty. */
export function checkFill(boxes: FillBox[], values: FillValues): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const b of boxes) {
    const v = filled(values, b.key);
    if (b.key === 'address.pincode' && v && !/^\d{6}$/.test(v)) errors[b.key] = 'PIN code is 6 digits';
    if (b.key.endsWith('.mobile') && v && !MOBILE.test(v)) errors[b.key] = MOBILE_MESSAGE;
    if (b.key === 'rollNumber' && v && !(/^\d{1,12}$/.test(v) && Number(v) >= 1)) errors[b.key] = 'The roll number must be a whole number of up to 12 digits';
  }
  if (boxes.some(b => b.key === 'add.name')) {
    const name = filled(values, 'add.name');
    const gives = name || filled(values, 'add.mobile');
    if (gives && name.length < 2) errors['add.name'] = 'Enter the name';
  }
  return errors;
}

/** What to send for the boxes that were filled. */
export function requestsFor(boxes: FillBox[], values: FillValues, student: FillStudent): FillRequests {
  const patch: Record<string, unknown> = {};
  const address: Record<string, string> = {};
  const previous: Record<string, string> = {};
  const custom: Record<string, string> = {};
  const guardians = new Map<string, { mobile?: string; occupation?: string }>();
  for (const b of boxes) {
    const v = filled(values, b.key);
    if (!v) continue;
    if (b.key.startsWith('address.')) address[b.key.slice(8)] = v;
    else if (b.key.startsWith('previous.')) previous[b.key.slice(9)] = v;
    else if (b.key.startsWith('custom.')) custom[b.key.slice(7)] = v;
    else if (b.key.startsWith('g.')) {
      const [, id, field] = b.key.split('.');
      guardians.set(id, { ...(guardians.get(id) ?? {}), [field]: v });
    } else if (b.key === 'rollNumber') continue;
    else if (!b.key.startsWith('add.')) patch[b.key] = v;
  }
  if (Object.keys(address).length > 0) {
    patch.address = { ...student.address, ...address };
  }
  if (Object.keys(previous).length > 0) {
    const had = student.previousSchool;
    patch.previousSchool = {
      name: previous.name ?? had?.name ?? null,
      lastClass: previous.lastClass ?? had?.lastClass ?? null,
      tcNumber: previous.tcNumber ?? had?.tcNumber ?? null,
      ...(had?.tcDate !== undefined ? { tcDate: had.tcDate } : {}),
    };
  }
  if (Object.keys(custom).length > 0) patch.custom = custom;

  const name = filled(values, 'add.name');
  const mobile = filled(values, 'add.mobile');
  const fixed = boxes.find(b => b.key === 'add.name')?.relation;
  const roll = filled(values, 'rollNumber');
  return {
    ...(roll ? { roll: Number(roll) } : {}),
    patch: Object.keys(patch).length > 0 ? patch : null,
    guardians: [...guardians].map(([id, body]) => ({ id, body })),
    add: name
      ? { name, relation: fixed ?? (filled(values, 'add.relation') || 'Father'), ...(mobile ? { mobile } : {}) }
      : null,
  };
}

const PARENT_LABELS = ["Parent's name", "Parent's mobile number", "Parent's occupation", 'Father and mother'];

/** What the list says is missing that the phone has no box for (a detail of a kind it does not ask): left for the website, and said. */
export function leftForWebsite(missing: string[], customFields: CustomFieldDef[]): string[] {
  const asked = new Set([
    ...OWN.map(o => o.label),
    ...PARENT_LABELS,
    ...customFields.filter(f => f.type !== 'yesNo').map(f => f.label),
  ]);
  return missing.filter(m => !asked.has(m));
}

/** The parent a student lacks when the school needs both: "Father" or "Mother"; null when they have both, or none (then a first parent is asked). */
export function lackingParent(relations: string[]): 'Father' | 'Mother' | null {
  if (relations.length === 0) {
    return null;
  }
  if (!relations.includes('Father')) {
    return 'Father';
  }
  return relations.includes('Mother') ? null : 'Mother';
}

/** What the card says for a missing detail: "Father and mother" says which one is lacking ("Mother's details"). */
export function missingLabel(label: string, relations: string[]): string {
  const lacking = lackingParent(relations);
  return label === 'Father and mother' && lacking ? `${lacking}'s details` : label;
}
