import type { Letter, LetterPerson, LetterTemplates, LettersOverview } from "../types";

/** Letters data for page tests. */
export const JOINING_WORDING = [
  "Dear {name},",
  "",
  "We appoint you as {post} at {school name} from {joining date}.",
  "",
  "Salary: {salary}",
  "Probation period: {probation}",
  "School timing: {timing}",
].join("\n");
export const EXPERIENCE_WORDING = "{name} worked at {school name} as {post} from {joining date} to {last working day}.";

export const person = (over: Partial<LetterPerson> = {}): LetterPerson => ({
  key: "t:meena",
  type: "teacher",
  id: "meena",
  teacherId: "meena",
  name: "Meena Singh",
  post: "PGT Mathematics",
  employeeCode: "T-01",
  joiningDate: "2026-04-01",
  working: true,
  alsoTeaches: false,
  hasLogin: true,
  worksIn: [],
  joining: null,
  experience: null,
  ...over,
});

export const MEENA = person();
export const RITA = person({
  key: "s:rita",
  type: "staff",
  id: "rita",
  teacherId: null,
  name: "Rita Das",
  post: "Receptionist",
  employeeCode: null,
  joiningDate: null,
  hasLogin: false,
  joining: { id: "l-rita", number: "JL/2026-2027/0001", issuedOn: "2026-06-15" },
});
export const NEHA = person({ key: "s:neha", type: "staff", id: "neha", teacherId: "t-neha", name: "Neha Joshi", post: "Vice Principal", alsoTeaches: true });
export const DEV = person({ key: "t:dev", id: "dev", teacherId: "dev", name: "Dev Patel", post: "TGT English", joiningDate: "2024-04-01", working: false, hasLogin: false });

export const overview = (people: LetterPerson[] = [MEENA, NEHA, RITA, DEV]): LettersOverview => ({
  schoolName: "Sunrise Public School",
  people,
  templates: {
    joining: { key: "joining-formal", name: "Appointment letter", body: JOINING_WORDING },
    experience: { key: "experience-formal", name: "Experience certificate", body: EXPERIENCE_WORDING },
  },
});

export const letter = (over: Partial<Letter> = {}): Letter => ({
  id: "l-rita",
  kind: "joining",
  number: "JL/2026-2027/0001",
  issuedOn: "2026-06-15",
  body: "Dear Rita Das,\n\nWe appoint you.",
  facts: { post: "Receptionist", employeeCode: null, joiningDate: "2026-06-15", lastDay: null, salary: null, probation: null, timing: null },
  person: { type: "staff", id: "rita", name: "Rita Das" },
  status: "valid",
  cancelReason: null,
  cancelledBy: null,
  issuedBy: "Asha Verma",
  school: { name: "Sunrise Public School", address: "12 MG Road, Bhopal", phone: "9876500000", email: null, board: "CBSE", affiliationNumber: "1030", logoUrl: "" },
  principalName: "R. K. Sharma",
  ...over,
});

const template = (key: string, kind: "joining" | "experience", name: string, body: string, over: Partial<LetterTemplates["templates"][number]> = {}) => ({
  key,
  kind,
  name,
  body,
  ready: true,
  changed: false,
  selected: false,
  ...over,
});

export const templates = (own: LetterTemplates["templates"] = []): LetterTemplates => ({
  templates: [
    template("joining-formal", "joining", "Appointment letter", JOINING_WORDING, { selected: !own.some((t) => t.kind === "joining" && t.selected) }),
    template("joining-short", "joining", "Joining letter (short)", "Dear {name}, welcome."),
    ...own.filter((t) => t.kind === "joining"),
    template("experience-formal", "experience", "Experience certificate", EXPERIENCE_WORDING, { selected: !own.some((t) => t.kind === "experience" && t.selected) }),
    template("experience-short", "experience", "Experience letter (short)", "{name} served here."),
    ...own.filter((t) => t.kind === "experience"),
  ],
  placeholders: {
    joining: ["name", "post", "joining date", "employee code", "school name", "salary", "probation", "timing"],
    experience: ["name", "post", "joining date", "employee code", "school name", "last working day"],
  },
});
