import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { Types } from "mongoose";
import app from "../../../app";
import { hashPassword } from "../../../utils/authUtils";
import { plannedClasses } from "../../academics/constants";
import { AcademicYear } from "../../academics/models/AcademicYear";
import { SchoolClass } from "../../academics/models/SchoolClass";
import { OnboardingService } from "../../onboarding/services/onboarding.service";
import { step1Schema } from "../../onboarding/schemas/onboarding.schemas";
import { User } from "../../users/models/User";
import { Tenant } from "../models/Tenant";
import { ReviewService } from "../services/review.service";
import { sidesOfSchool } from "../services/schoolSides";
import { createTenant } from "../services/tenantFactory";

/**
 * A school with more than one branch (two addresses): each branch has its own address, contact, UDISE+ code, boards, classes and timing.
 * The first branch is the school's own fields; the others are `profile.otherBranches`. Approval makes a side for every medium of every
 * branch, and the administrator's session lists the sides with their branch and its address (the top bar's Branch and Medium switches).
 */

const PASSWORD = "Sch00l@Admin";
const passwordHash = hashPassword(PASSWORD);
const auth = (token: string, medium?: string) => ({ Authorization: `Bearer ${token}`, ...(medium ? { "X-School-Medium": medium } : {}) });

const school = { schoolName: "", schoolType: "Private", approxStudents: 900, udiseCode: "23010100101", establishedYear: 1998 };
const address = (city: string, pincode: string) => ({
  addressLine1: `12 ${city} Road`,
  addressLine2: "",
  city,
  state: "Madhya Pradesh",
  division: "Indore",
  district: "Indore",
  pincode,
  schoolPhone: "7312345678",
  schoolEmail: `office.${city.toLowerCase()}@branch.example`,
  website: "",
});
const plan = (medium: string, lowest = "1", highest = "2") => ({
  medium,
  lowestClass: lowest,
  highestClass: highest,
  seniorStreams: [],
  classes: plannedClasses(lowest as never, highest as never).map((c) => ({ name: c.name, sections: 1, seats: 40 })),
  week: { days: [1, 2, 3, 4, 5], usual: [{ kind: "period", label: "", start: "08:00", end: "08:40" }], saturday: null },
});
const cbse = (...mediums: string[]) => ({ board: "CBSE", mediums, plans: mediums.map((m) => plan(m)) });
const year = { name: "2026-2027", startDate: "2026-04-01", endDate: "2027-03-31" };

let serial = 0;
beforeEach(() => {
  serial += 1;
});

/** A school part-way through its sign-up, and its administrator. */
async function signingUp() {
  const email = `admin${serial}@branches.example`;
  const tenant = await createTenant({ name: `Branch School ${serial}`, contactEmail: email, approvalStatus: "onboarding", source: "signup" });
  const admin = await User.create({ name: "Asha Verma", email, passwordHash: await passwordHash, role: "school_admin", tenantId: tenant._id });
  return { caller: { userId: admin._id.toString(), tenantId: tenant._id.toString() }, email, tenantId: tenant._id.toString() };
}

const step1 = (branches: object[] = [], over: object = {}) => ({
  ...school,
  schoolName: `Branch School ${serial}`,
  ...address("Indore", "452001"),
  branchName: "Vijay Nagar",
  branches,
  ...over,
});
const palasia = (over: object = {}) => ({ branchName: "Palasia", ...address("Palasia", "452002"), udiseCode: "23010100202", ...over });

const caught = async (work: Promise<unknown>) => {
  try {
    await work;
  } catch (err) {
    return err as { code?: string; details?: unknown; issues?: { path: (string | number)[]; message: string }[] };
  }
  throw new Error("expected a refusal");
};

describe("step 1: the branches", () => {
  const problems = (body: unknown) => {
    const result = step1Schema.safeParse(body);
    return result.success ? {} : Object.fromEntries(result.error.issues.map((i) => [i.path.join("."), i.message]));
  };

  it("a school with one branch needs no branch name", () => {
    expect(problems(step1([], { branchName: "" }))).toEqual({});
  });

  it("a second branch needs its own address and contact; the names may be left empty", () => {
    const found = problems(step1([{ branchName: "", ...address("", "1"), division: "" }], { branchName: "" }));
    expect(Object.keys(found).sort()).toEqual(["branches.0.city", "branches.0.division", "branches.0.pincode", "branches.0.schoolEmail"]);
  });

  it("branches left unnamed are called Branch 1 and Branch 2", () => {
    const parsed = step1Schema.parse(step1([palasia({ branchName: "" })], { branchName: "" }));
    expect([parsed.branchName, ...parsed.branches.map((b) => b.branchName)]).toEqual(["Branch 1", "Branch 2"]);
    expect(problems(step1([palasia({ branchName: "a" })]))).toEqual({ "branches.0.branchName": "Enter at least 2 letters" });
    // Typing another branch's default name is the same name twice.
    expect(problems(step1([palasia({ branchName: "" })], { branchName: "Branch 2" }))).toEqual({ "branches.0.branchName": "Another branch has this name" });
  });

  it("two branches cannot have one name", () => {
    expect(problems(step1([palasia({ branchName: "vijay nagar" })]))).toEqual({ "branches.0.branchName": "Another branch has this name" });
  });

  it("a school has at most 3 branches", () => {
    const three = Array.from({ length: 3 }, (_, i) => palasia({ branchName: `Branch ${i + 2}` }));
    expect(problems(step1(three))).toEqual({ branches: "A school can have at most 3 branches" });
    expect(problems(step1(three.slice(0, 2)))).toEqual({});
  });
});

describe("saving the branches", () => {
  it("keeps each other branch with a key of its own, and the first branch's name", async () => {
    const { caller, tenantId } = await signingUp();
    const state = await OnboardingService.saveStep(caller, 1, step1([palasia()]));
    expect(state.steps[2].branchName).toBe("Vijay Nagar");
    expect(state.steps[2].branches).toEqual([
      // The form sent another address for the branch: every branch has the school's sign-up email.
      expect.objectContaining({ branchName: "Palasia", city: "Palasia", pincode: "452002", udiseCode: "23010100202", schoolEmail: state.steps[2].schoolEmail }),
    ]);
    expect(state.steps[2].schoolEmail).toMatch(/^admin[0-9]+@branches[.]example$/);
    expect(state.steps[2].branches[0].key).toMatch(/^b[a-z0-9]+$/);
    expect(state.steps[1].branchBoards).toEqual([{ key: state.steps[2].branches[0].key, branchName: "Palasia", boards: [] }]);
    expect((await Tenant.findById(tenantId).lean())?.address?.city).toBe("Indore");
  });

  it("step 2 takes the boards of every branch, by its key", async () => {
    const { caller } = await signingUp();
    const first = await OnboardingService.saveStep(caller, 1, step1([palasia()]));
    const key = first.steps[2].branches[0].key;
    const state = await OnboardingService.saveStep(caller, 2, { academicYear: year, boards: [cbse("English")], branchBoards: [{ key, boards: [cbse("English", "Hindi")] }] });
    expect(state.steps[1].boards.map((b) => b.mediums)).toEqual([["English"]]);
    expect(state.steps[1].branchBoards[0].boards.map((b) => b.mediums)).toEqual([["English", "Hindi"]]);
    expect(state.onboarding.completedSteps).toEqual(expect.arrayContaining([1, 2]));
  });

  it("step 2 is refused when a branch is missing or unknown", async () => {
    const { caller } = await signingUp();
    const first = await OnboardingService.saveStep(caller, 1, step1([palasia()]));
    const key = first.steps[2].branches[0].key;
    expect((await caught(OnboardingService.saveStep(caller, 2, { academicYear: year, boards: [cbse("English")], branchBoards: [] }))).code).toBe("BRANCHES_CHANGED");
    expect((await caught(OnboardingService.saveStep(caller, 2, { academicYear: year, boards: [cbse("English")], branchBoards: [{ key: "bnope", boards: [cbse("English")] }] }))).code).toBe("BRANCHES_CHANGED");
    const both = [{ key, boards: [cbse("English")] }, { key, boards: [cbse("English")] }];
    expect((await caught(OnboardingService.saveStep(caller, 2, { academicYear: year, boards: [cbse("English")], branchBoards: both }))).code).toBe("BRANCHES_CHANGED");
  });

  it("a branch's boards say what is wrong under that branch", async () => {
    const { caller } = await signingUp();
    const first = await OnboardingService.saveStep(caller, 1, step1([palasia()]));
    const key = first.steps[2].branches[0].key;
    const err = await caught(OnboardingService.saveStep(caller, 2, { academicYear: year, boards: [cbse("English")], branchBoards: [{ key, boards: [] }] }));
    expect(err.issues?.map((i) => i.path.join("."))).toEqual(["branchBoards.0.boards"]);
  });

  it("renaming a branch in step 1 keeps its boards; adding one opens step 2 again", async () => {
    const { caller } = await signingUp();
    const first = await OnboardingService.saveStep(caller, 1, step1([palasia()]));
    const key = first.steps[2].branches[0].key;
    await OnboardingService.saveStep(caller, 2, { academicYear: year, boards: [cbse("English")], branchBoards: [{ key, boards: [cbse("Hindi")] }] });

    const renamed = await OnboardingService.saveStep(caller, 1, step1([palasia({ key, branchName: "Palasia Square" })]));
    expect(renamed.steps[1].branchBoards).toEqual([expect.objectContaining({ key, branchName: "Palasia Square", boards: [expect.objectContaining({ mediums: ["Hindi"] })] })]);
    expect(renamed.onboarding.completedSteps).toContain(2);

    const added = await OnboardingService.saveStep(caller, 1, step1([palasia({ key }), palasia({ branchName: "Rau", city: "Rau" })]));
    expect(added.steps[1].branchBoards.map((b) => b.boards.length)).toEqual([1, 0]);
    expect(added.onboarding.completedSteps).not.toContain(2);
  });

  it("taking the branches away again leaves one branch, with no name", async () => {
    const { caller } = await signingUp();
    await OnboardingService.saveStep(caller, 1, step1([palasia()]));
    const state = await OnboardingService.saveStep(caller, 1, step1([], { branchName: "Vijay Nagar" }));
    expect(state.steps[2].branches).toEqual([]);
    expect(state.steps[2].branchName).toBe("");
  });

  it("cannot be submitted while a branch has no boards", async () => {
    const { caller } = await signingUp();
    // Every step filled in for one branch, then a second branch added: it has no boards yet.
    await OnboardingService.saveStep(caller, 1, step1());
    await OnboardingService.saveStep(caller, 2, { academicYear: year, boards: [cbse("English")] });
    await OnboardingService.saveStep(caller, 3, { adminName: "Asha Verma", designation: "Principal", mobile: "9876543210" });
    await OnboardingService.saveStep(caller, 1, step1([palasia()]));
    const err = await caught(OnboardingService.submit(caller));
    expect(err.code).toBe("ONBOARDING_INCOMPLETE");
    expect(err.details).toEqual({ missingSteps: expect.arrayContaining([2]) });
  });
});

/** A school with two branches, signed up through the form and approved, and its administrator signed in. */
async function approvedWithBranches(firstBoards: object[], otherBoards: object[]) {
  const { caller, email, tenantId } = await signingUp();
  const first = await OnboardingService.saveStep(caller, 1, step1([palasia()]));
  const key = first.steps[2].branches[0].key;
  await OnboardingService.saveStep(caller, 2, { academicYear: year, boards: firstBoards, branchBoards: [{ key, boards: otherBoards }] });
  await Tenant.updateOne({ _id: tenantId }, { $set: { approvalStatus: "pending" } });
  await ReviewService.approve(tenantId, new Types.ObjectId().toString());
  const login = await request(app).post("/api/v1/auth/login").send({ email, password: PASSWORD });
  return { tenantId, key, token: login.body.data.accessToken as string, mediums: login.body.data.tenant.mediums as { id: string; label: string; branch?: { key: string; name: string; address: string } }[] };
}

describe("an approved school with two branches", () => {
  it("has a side for every medium of every branch, each in its branch", async () => {
    const s = await approvedWithBranches([cbse("English")], [cbse("English", "Hindi")]);
    expect(s.mediums.map((m) => [m.branch?.name, m.label])).toEqual([
      ["Vijay Nagar", "CBSE · English Medium"],
      ["Palasia", "CBSE · English Medium"],
      ["Palasia", "CBSE · Hindi Medium"],
    ]);
    expect(s.mediums[0].id).toBe(s.tenantId);
    expect(s.mediums[0].branch).toEqual({ key: "main", name: "Vijay Nagar", address: "12 Indore Road, Indore, Madhya Pradesh 452001" });
    expect(s.mediums[1].branch).toEqual({ key: s.key, name: "Palasia", address: "12 Palasia Road, Palasia, Indore, Madhya Pradesh 452002" });
  });

  it("even with one medium in each branch: the branches are the switch", async () => {
    const s = await approvedWithBranches([cbse("English")], [cbse("Hindi")]);
    expect(s.mediums.map((m) => [m.branch?.name, m.label])).toEqual([
      ["Vijay Nagar", "CBSE · English Medium"],
      ["Palasia", "CBSE · Hindi Medium"],
    ]);
  });

  it("a side of the other branch has that branch's address, contact and UDISE+ code, and its own classes", async () => {
    const s = await approvedWithBranches([cbse("English")], [cbse("English")]);
    const side = await Tenant.findById(s.mediums[1].id).lean();
    expect(side?.address?.city).toBe("Palasia");
    expect(side?.contactPhone).toBe("7312345678");
    expect(side?.schoolEmail).toBe((await Tenant.findById(s.tenantId).lean())?.contactEmail);
    expect(side?.profile?.udiseCode).toBe("23010100202");
    expect(side?.profile?.otherBranches).toBeUndefined();
    expect(side?.branch).toEqual({ key: s.key, name: "Palasia" });
    expect(await SchoolClass.countDocuments({ tenantId: s.mediums[1].id })).toBe(2);
    expect(await SchoolClass.countDocuments({ tenantId: s.tenantId })).toBe(2);
  });

  it("moving to the other branch answers for it, and the session is still the school", async () => {
    const s = await approvedWithBranches([cbse("English")], [cbse("English")]);
    const me = await request(app).get("/api/v1/auth/me").set(auth(s.token, s.mediums[1].id));
    expect(me.status).toBe(200);
    expect(me.body.data.tenant.id).toBe(s.tenantId);
  });

  it("messages name a side with its branch", async () => {
    const s = await approvedWithBranches([cbse("English")], [cbse("English")]);
    expect((await sidesOfSchool(s.tenantId)).map((side) => side.label)).toEqual(["Vijay Nagar · CBSE · English Medium", "Palasia · CBSE · English Medium"]);
  });

  it("changing the school's details from Settings leaves the other branch's address alone", async () => {
    const s = await approvedWithBranches([cbse("English")], [cbse("English")]);
    const emailBefore = (await Tenant.findById(s.tenantId).lean())?.schoolEmail;
    const body = { ...step1(), schoolName: `Branch School ${serial} Renamed`, ...address("Mhow", "453441") };
    const saved = await request(app).put("/api/v1/onboarding/profile").set(auth(s.token)).send(body);
    expect(saved.status).toBe(200);
    const side = await Tenant.findById(s.mediums[1].id).lean();
    expect(side?.name).toBe(`Branch School ${serial} Renamed`);
    expect(side?.address?.city).toBe("Palasia");
    expect((await Tenant.findById(s.tenantId).lean())?.address?.city).toBe("Mhow");
    // Another address was sent for the school's email: it is the sign-up one and stays.
    expect((await Tenant.findById(s.tenantId).lean())?.schoolEmail).toBe(emailBefore);
    expect(emailBefore).toMatch(/^admin[0-9]+@branches[.]example$/);
  });
});

/** An approved school with one branch and one medium, signed in. */
async function approvedWithOneBranch() {
  const { caller, email, tenantId } = await signingUp();
  await OnboardingService.saveStep(caller, 1, step1([], { branchName: "" }));
  await OnboardingService.saveStep(caller, 2, { academicYear: year, boards: [cbse("English")] });
  await Tenant.updateOne({ _id: tenantId }, { $set: { approvalStatus: "pending" } });
  await ReviewService.approve(tenantId, new Types.ObjectId().toString());
  const login = await request(app).post("/api/v1/auth/login").send({ email, password: PASSWORD });
  return { tenantId, token: login.body.data.accessToken as string };
}

const newBranch = (over: object = {}) => ({ branch: palasia(), boards: [cbse("English", "Hindi")], ...over });
const sessionSides = async (token: string) =>
  (await request(app).get("/api/v1/auth/me").set(auth(token))).body.data.tenant.mediums as { id: string; label: string; branch?: { key: string; name: string; address: string } }[];

describe("adding a branch after approval", () => {
  it("names the branch the school has, and makes the new one's sides with their classes in the running year", async () => {
    const s = await approvedWithOneBranch();
    expect(await sessionSides(s.token)).toEqual([]);
    const res = await request(app).post("/api/v1/onboarding/branches").set(auth(s.token)).send(newBranch({ mainBranchName: "Vijay Nagar" }));
    expect(res.status).toBe(200);
    expect(res.body.data.steps[2].branchName).toBe("Vijay Nagar");
    expect(res.body.data.steps[2].branches.map((b: { branchName: string }) => b.branchName)).toEqual(["Palasia"]);

    const sides = await sessionSides(s.token);
    expect(sides.map((m) => [m.branch?.name, m.label])).toEqual([
      ["Vijay Nagar", "CBSE · English Medium"],
      ["Palasia", "CBSE · English Medium"],
      ["Palasia", "CBSE · Hindi Medium"],
    ]);
    expect(res.body.data.sideId).toBe(sides[1].id);
    expect(await SchoolClass.countDocuments({ tenantId: sides[1].id })).toBe(2);
    const side = await Tenant.findById(sides[1].id).lean();
    expect(side?.address?.city).toBe("Palasia");
    expect((await AcademicYear.findOne({ tenantId: sides[1].id, status: "active" }).lean())?.name).toBe("2026-2027");
  });

  it("both names may be left empty: the branch the school has is Branch 1, the new one Branch 2", async () => {
    const s = await approvedWithOneBranch();
    const res = await request(app).post("/api/v1/onboarding/branches").set(auth(s.token)).send(newBranch({ branch: palasia({ branchName: "" }) }));
    expect(res.status).toBe(200);
    expect((await sessionSides(s.token)).map((m) => m.branch?.name)).toEqual(["Branch 1", "Branch 2", "Branch 2"]);
  });

  it("refuses a name another branch has", async () => {
    const s = await approvedWithBranches([cbse("English")], [cbse("English")]);
    const res = await request(app).post("/api/v1/onboarding/branches").set(auth(s.token)).send(newBranch({ branch: palasia({ branchName: "vijay nagar" }) }));
    expect(res.status).toBe(409);
    expect(res.body.code).toBe("BRANCH_NAME_TAKEN");
  });

  it("a school has at most 3 branches", async () => {
    const s = await approvedWithBranches([cbse("English")], [cbse("English")]);
    for (const name of ["Rau"]) {
      expect((await request(app).post("/api/v1/onboarding/branches").set(auth(s.token)).send(newBranch({ branch: palasia({ branchName: name }), boards: [cbse("English")] }))).status).toBe(200);
    }
    const sixth = await request(app).post("/api/v1/onboarding/branches").set(auth(s.token)).send(newBranch({ branch: palasia({ branchName: "Dewas" }) }));
    expect(sixth.status).toBe(409);
    expect(sixth.body.code).toBe("LIMIT_REACHED");
  });

  it("asks for at least one board, with its classes", async () => {
    const s = await approvedWithOneBranch();
    const res = await request(app).post("/api/v1/onboarding/branches").set(auth(s.token)).send(newBranch({ mainBranchName: "Vijay Nagar", boards: [] }));
    expect(res.status).toBe(400);
  });
});

describe("changing another branch after approval", () => {
  it("changes its name, address, contact and UDISE+ code everywhere, and leaves the first branch alone", async () => {
    const s = await approvedWithBranches([cbse("English")], [cbse("English", "Hindi")]);
    const body = palasia({ branchName: "Palasia Square", ...address("Rau", "453331"), udiseCode: "23010100303" });
    const res = await request(app).put(`/api/v1/onboarding/branches/${s.key}`).set(auth(s.token)).send(body);
    expect(res.status).toBe(200);
    expect(res.body.data.steps[2].branches[0]).toMatchObject({ branchName: "Palasia Square", city: "Rau", pincode: "453331", udiseCode: "23010100303" });
    for (const id of [s.mediums[1].id, s.mediums[2].id]) {
      const side = await Tenant.findById(id).lean();
      const schoolEmail = (await Tenant.findById(s.tenantId).lean())?.contactEmail;
      expect([side?.branch?.name, side?.address?.city, side?.profile?.udiseCode, side?.schoolEmail]).toEqual(["Palasia Square", "Rau", "23010100303", schoolEmail]);
      expect(await SchoolClass.countDocuments({ tenantId: id })).toBe(2);
    }
    expect((await Tenant.findById(s.tenantId).lean())?.address?.city).toBe("Indore");
    expect((await sessionSides(s.token))[1].branch).toEqual({ key: s.key, name: "Palasia Square", address: "12 Rau Road, Rau, Indore, Madhya Pradesh 453331" });
  });

  it("refuses a branch of another school, and a name another branch has", async () => {
    const s = await approvedWithBranches([cbse("English")], [cbse("English")]);
    expect((await request(app).put("/api/v1/onboarding/branches/bnotmine").set(auth(s.token)).send(palasia())).status).toBe(404);
    const clash = await request(app).put(`/api/v1/onboarding/branches/${s.key}`).set(auth(s.token)).send(palasia({ branchName: "Vijay Nagar" }));
    expect(clash.status).toBe(409);
    expect(clash.body.details).toEqual([{ path: "branchName", message: "Another branch has this name." }]);
  });

  it("the first branch is renamed from the school's own details", async () => {
    const s = await approvedWithBranches([cbse("English")], [cbse("English")]);
    const res = await request(app).put("/api/v1/onboarding/profile").set(auth(s.token)).send({ ...step1(), branchName: "Vijay Nagar Main" });
    expect(res.status).toBe(200);
    expect(res.body.data.steps[2].branchName).toBe("Vijay Nagar Main");
    expect((await sessionSides(s.token)).map((m) => m.branch?.name)).toEqual(["Vijay Nagar Main", "Palasia"]);
  });
});
