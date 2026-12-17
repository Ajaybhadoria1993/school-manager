import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import { generateDay, DEFAULT_SETUP } from "../../../utils/timings";
import { plannedClassNames } from "../../../utils/mediumPlans";
import type { BranchDetails, MediumPlan, SchoolSteps } from "../../../types";
import { StepAcademic, StepClasses, StepSchool } from "../steps";
import { StepReview } from "../StepReview";
import { Wizard } from "../Wizard";

/**
 * A school with more than one branch: School Details asks how many, and each branch gets a tab with its own name, address, contact and
 * UDISE+ code. Academic Year (one year for all) and Class Sections have a tab per branch for its boards and each medium's classes.
 */

const USUAL = generateDay(DEFAULT_SETUP).slots;
const savedPlan = (medium: string): MediumPlan => ({
  medium,
  lowestClass: "1",
  highestClass: "2",
  seniorStreams: [],
  classes: plannedClassNames("1", "2", []).map((name) => ({ name, sections: 2, seats: 30 })),
  week: { days: [1, 2, 3, 4, 5], usual: USUAL, saturday: null },
});
const board = (plans: MediumPlan[]) => ({ board: "CBSE", stateBoard: "", otherBoard: "", affiliationNumber: "", mediums: plans.map((p) => p.medium), plans });

const school = (over: Partial<SchoolSteps[1]> = {}): SchoolSteps[1] => ({
  schoolName: "Ganesha Public School",
  schoolType: "Private",
  boards: [],
  branchBoards: [],
  lowestClass: null,
  highestClass: null,
  approxStudents: 300,
  sessionStartMonth: 4,
  academicYear: { name: "2026-2027", startDate: "2026-04-01", endDate: "2027-03-31", status: null },
  udiseCode: "",
  establishedYear: null,
  logoUrl: "",
  ...over,
});
const place = { addressLine1: "12 MG Road", addressLine2: "", city: "Indore", state: "Madhya Pradesh", pincode: "452010", division: "Indore", district: "Indore", schoolPhone: "7314012345", schoolEmail: "office@ganesha.example", website: "" };
const address = (over: Partial<SchoolSteps[2]> = {}): SchoolSteps[2] => ({ ...place, branchName: "", branches: [], ...over });
const palasia: BranchDetails = { key: "b1", branchName: "Palasia", ...place, addressLine1: "5 AB Road", pincode: "452001", schoolEmail: "palasia@ganesha.example", udiseCode: "" };

function showSchool(values: SchoolSteps[1] & SchoolSteps[2], onSubmit: Mock = vi.fn(async () => null)) {
  render(
    <Provider store={store}>
      <StepSchool initial={values} onSubmit={onSubmit} saving={false} />
    </Provider>
  );
  return { onSubmit, user: userEvent.setup() };
}

const save = (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByRole("button", { name: /save & continue/i }));
const tab = (name: string) => screen.getByRole("tab", { name: new RegExp(name) });

beforeEach(() => {
  for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("School Details with branches", () => {
  it("a school starts with 1 branch: no tabs and no branch name", () => {
    showSchool({ ...school(), ...address() });
    expect(screen.getByRole("button", { name: /How many branches/ })).toHaveTextContent("1 branch");
    expect(screen.queryByRole("tablist")).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Branch name/)).not.toBeInTheDocument();
  });

  it("offers 1, 2 or 3 branches, no more", async () => {
    const { user } = showSchool({ ...school(), ...address() });
    await user.click(screen.getByRole("button", { name: /How many branches/ }));
    expect((await screen.findAllByRole("option")).map((o) => o.textContent)).toEqual(["1 branch", "2 branches", "3 branches"]);
  });

  it("the type of school starts as Private", () => {
    showSchool({ ...school({ schoolType: null }), ...address() });
    expect(screen.getByRole("button", { name: /Type of school/ })).toHaveTextContent("Private");
  });

  it("2 branches opens a tab for each; a new branch starts with the first one's contact and city, not its street", async () => {
    const { user } = showSchool({ ...school(), ...address() });
    await user.click(screen.getByRole("button", { name: /How many branches/ }));
    await user.click(await screen.findByRole("option", { name: "2 branches" }));
    expect(screen.getByRole("button", { name: /How many branches/ })).toHaveTextContent("2 branches");
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["Branch 1", "Branch 2"]);
    expect(screen.getByLabelText(/Street address/)).toHaveValue("12 MG Road");
    await user.click(tab("Branch 2"));
    expect(screen.getByLabelText(/Street address/)).toHaveValue("");
    expect(screen.getByLabelText(/PIN code/)).toHaveValue("");
    expect(screen.getByLabelText(/City \/ town/)).toHaveValue("Indore");
    // Every branch has the school's own email, and it cannot be changed there either.
    expect(screen.getByLabelText(/School email/)).toHaveValue("office@ganesha.example");
    expect(screen.getByLabelText(/School email/)).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/Branch name/), { target: { value: "Palasia" } });
    expect(tab("Palasia")).toHaveAttribute("aria-selected", "true");
  });

  it("the number of branches chosen first: branch 1's details typed afterwards still reach branch 2 when it is opened", async () => {
    const blank = address({ addressLine1: "", city: "", state: "", pincode: "", division: "", district: "", schoolPhone: "" });
    const { user } = showSchool({ ...school(), ...blank });
    await user.click(screen.getByRole("button", { name: /How many branches/ }));
    await user.click(await screen.findByRole("option", { name: "2 branches" }));
    fireEvent.change(screen.getByLabelText(/Division/), { target: { value: "Indore" } });
    fireEvent.change(screen.getByLabelText(/District/), { target: { value: "Indore" } });
    fireEvent.change(screen.getByLabelText(/City \/ town/), { target: { value: "Indore" } });
    fireEvent.change(screen.getByLabelText(/Branch phone/), { target: { value: "7314012345" } });
    await user.click(tab("Branch 2"));
    expect(screen.getByLabelText(/City \/ town/)).toHaveValue("Indore");
    expect(screen.getByLabelText(/District/)).toHaveValue("Indore");
    expect(screen.getByLabelText(/Division/)).toHaveValue("Indore");
    expect(screen.getByLabelText(/Branch phone/)).toHaveValue("7314012345");
    expect(screen.getByLabelText(/Street address/)).toHaveValue("");
    // What the person empties stays empty when the tab is opened again.
    fireEvent.change(screen.getByLabelText(/City \/ town/), { target: { value: "" } });
    await user.click(tab("Branch 1"));
    await user.click(tab("Branch 2"));
    expect(screen.getByLabelText(/City \/ town/)).toHaveValue("");
  });

  it("choosing 3 in How many adds a third tab", async () => {
    const { user } = showSchool({ ...school(), ...address() });
    await user.click(screen.getByRole("button", { name: /How many branches/ }));
    await user.click(await screen.findByRole("option", { name: "3 branches" }));
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["Branch 1", "Branch 2", "Branch 3"]);
  });

  it("sends every branch, the first one's name, and the saved keys", async () => {
    const { user, onSubmit } = showSchool({ ...school(), ...address({ branchName: "Vijay Nagar", branches: [palasia] }) });
    await save(user);
    expect(onSubmit).toHaveBeenCalledTimes(1);
    const sent = onSubmit.mock.calls[0][0];
    expect(sent.branchName).toBe("Vijay Nagar");
    // The fixture's branch had another email: the school's own goes with it.
    expect(sent.branches).toEqual([expect.objectContaining({ key: "b1", branchName: "Palasia", addressLine1: "5 AB Road", schoolEmail: "office@ganesha.example" })]);
  });

  it("a problem in a branch that is not open opens its tab and marks it", async () => {
    const { user, onSubmit } = showSchool({ ...school(), ...address({ branchName: "Vijay Nagar", branches: [{ ...palasia, city: "" }] }) });
    await save(user);
    expect(onSubmit).not.toHaveBeenCalled();
    expect(tab("Palasia")).toHaveAttribute("aria-selected", "true");
    expect(within(tab("Palasia")).getByRole("img", { name: "Has something to fix" })).toBeInTheDocument();
    expect(screen.getByText("Enter the city.")).toBeInTheDocument();
  });

  it("the branch names are optional: left empty they are sent empty and the tabs say Branch 1 and Branch 2", async () => {
    const { user, onSubmit } = showSchool({ ...school(), ...address({ branchName: "", branches: [{ ...palasia, branchName: "" }] }) });
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["Branch 1", "Branch 2"]);
    expect(screen.getByLabelText(/Branch name/)).toHaveAttribute("placeholder", "Branch 1");
    await save(user);
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("each branch saves its own map pin", async () => {
    let spot = { latitude: 22.7196, longitude: 75.8577, accuracy: 5 };
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: { watchPosition: (ok: PositionCallback) => (ok({ coords: spot } as GeolocationPosition), 1), clearWatch: () => undefined },
    });
    const { user, onSubmit } = showSchool({ ...school(), ...address({ branchName: "Vijay Nagar", branches: [palasia] }) });
    await user.click(screen.getByRole("button", { name: "Use my location" }));
    await user.click(tab("Palasia"));
    spot = { latitude: 22.7244, longitude: 75.8839, accuracy: 5 };
    await user.click(screen.getByRole("button", { name: "Use my location" }));
    await save(user);
    const sent = onSubmit.mock.calls[0][0];
    expect([sent.latitude, sent.longitude]).toEqual(["22.7196000", "75.8577000"]);
    expect([sent.branches[0].latitude, sent.branches[0].longitude, sent.branches[0].addressLine1]).toEqual(["22.7244000", "75.8839000", "5 AB Road"]);
  });

  it("two branches cannot share a name", async () => {
    const { user, onSubmit } = showSchool({ ...school(), ...address({ branchName: "Palasia", branches: [palasia] }) });
    await save(user);
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getAllByText(/Another branch has this name/).length).toBeGreaterThan(0);
  });

  it("going back to 1 branch sends no other branches", async () => {
    const { user, onSubmit } = showSchool({ ...school(), ...address({ branchName: "Vijay Nagar", branches: [palasia] }) });
    await user.click(screen.getByRole("button", { name: /How many branches/ }));
    await user.click(await screen.findByRole("option", { name: "1 branch" }));
    expect(screen.queryByRole("tablist")).not.toBeInTheDocument();
    await save(user);
    expect(onSubmit.mock.calls[0][0]).toMatchObject({ branchName: "", branches: [] });
  });
});

describe("Academic Year and Class Sections with branches", () => {
  const twoBranches = () => school({ boards: [board([savedPlan("English")])], branchBoards: [{ key: "b1", branchName: "Palasia", boards: [] }] });

  it("one year for all, and a tab per branch for its boards; a new branch starts with an empty board", async () => {
    const onContinue = vi.fn();
    render(
      <Provider store={store}>
        <StepAcademic initial={twoBranches()} branchName="Vijay Nagar" onContinue={onContinue} />
      </Provider>
    );
    const user = userEvent.setup();
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["Vijay Nagar", "Palasia"]);
    await user.click(screen.getByRole("button", { name: /save & continue/i }));
    // Palasia has no board yet: its tab opens with the message.
    expect(onContinue).not.toHaveBeenCalled();
    expect(tab("Palasia")).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("Choose the board.")).toBeInTheDocument();
  });

  it("a branch on a board of its own says it: ICSE in the second branch", async () => {
    const icse = { ...board([savedPlan("English")]), board: "ICSE" };
    const values = school({ boards: [board([savedPlan("English")])], branchBoards: [{ key: "b1", branchName: "Palasia", boards: [icse] }] });
    render(
      <Provider store={store}>
        <StepClasses initial={values} branchName="Vijay Nagar" onSubmit={vi.fn()} saving={false} onFixAcademic={vi.fn()} onEditYear={vi.fn()} />
      </Provider>
    );
    await userEvent.setup().click(tab("Palasia"));
    expect(screen.getByRole("heading", { name: "ICSE · English Medium" })).toBeInTheDocument();
  });

  it("Class Sections shows the open branch's mediums and saves every branch's boards by key", async () => {
    const onSubmit = vi.fn(async () => null);
    const values = school({ boards: [board([savedPlan("English")])], branchBoards: [{ key: "b1", branchName: "Palasia", boards: [board([savedPlan("Hindi")])] }] });
    render(
      <Provider store={store}>
        <StepClasses initial={values} branchName="Vijay Nagar" onSubmit={onSubmit} saving={false} onFixAcademic={vi.fn()} onEditYear={vi.fn()} />
      </Provider>
    );
    const user = userEvent.setup();
    // Each branch has one board here, and each tab still says which.
    expect(screen.getByRole("region", { name: "CBSE · English Medium" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "CBSE · Hindi Medium" })).not.toBeInTheDocument();
    await user.click(tab("Palasia"));
    expect(screen.getByRole("region", { name: "CBSE · Hindi Medium" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /save & continue/i }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    const sent = (onSubmit.mock.calls[0] as unknown[])[0] as { boards: { mediums: string[] }[]; branchBoards: { key: string; boards: { mediums: string[] }[] }[] };
    expect(sent.boards.map((b) => b.mediums)).toEqual([["English"]]);
    expect(sent.branchBoards).toEqual([{ key: "b1", boards: [expect.objectContaining({ mediums: ["Hindi"] })] }]);
  });
});

describe("the branch tabs after School Details is saved", () => {
  it("appear on Academic Year even when the saved branches arrive after the screen opened", () => {
    const state = (branches: boolean) => ({
      approvalStatus: "onboarding" as const,
      onboarding: { status: "IN_PROGRESS" as const, currentStep: 2, completedSteps: [1], submittedAt: null, resubmittedCount: 0 },
      rejectionReason: null,
      steps: {
        1: school({ branchBoards: branches ? [{ key: "b1", branchName: "Palasia", boards: [] }] : [] }),
        2: address(branches ? { branchName: "Vijay Nagar", branches: [palasia] } : {}),
        3: { adminName: "Asha", designation: null, designationOther: "", mobile: "", alternateMobile: "" },
        4: { confirmed: false },
      },
    });
    const view = (branches: boolean) => (
      <Provider store={store}>
        <Wizard state={state(branches)} onSubmitted={vi.fn()} onLocked={vi.fn()} />
      </Provider>
    );
    const { rerender } = render(view(false));
    expect(screen.queryByRole("tablist")).not.toBeInTheDocument();
    rerender(view(true));
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["Vijay Nagar", "Palasia"]);
  });
});

describe("Review with branches", () => {
  it("shows each branch's address and its mediums under its name", () => {
    const steps: SchoolSteps = {
      1: school({ boards: [board([savedPlan("English")])], branchBoards: [{ key: "b1", branchName: "Palasia", boards: [board([savedPlan("Hindi")])] }] }),
      2: address({ branchName: "Vijay Nagar", branches: [palasia] }),
      3: { adminName: "Asha", designation: "Principal", designationOther: "", mobile: "9876543210", alternateMobile: "" },
      4: { confirmed: false },
    };
    render(<StepReview steps={steps} confirmed={false} onConfirmedChange={vi.fn()} onEdit={vi.fn()} onBack={vi.fn()} onSubmit={vi.fn()} submitting={false} resubmit={false} error={null} missingSteps={[]} />);
    expect(screen.getByRole("heading", { name: "Address and contact · Vijay Nagar" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Address and contact · Palasia" })).toBeInTheDocument();
    expect(screen.getByText("5 AB Road")).toBeInTheDocument();
    // The classes stand under their branch's name; each box says its board, and its Edit names the branch too.
    expect(screen.getByRole("heading", { name: "CBSE · English Medium" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "CBSE · Hindi Medium" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Edit Vijay Nagar · CBSE · English Medium" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Edit Palasia · CBSE · Hindi Medium" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Edit Address and contact · Palasia" })).toBeInTheDocument();
  });
});
