import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { RouterProvider, createMemoryRouter } from "react-router";
import { ToastProvider } from "../../../components/ui/toast-context";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import { AppThemeProvider } from "../../../theme/AppThemeProvider";
import { fakeApi, type Call, type Handler } from "../../../test/fakeApi";
import { signInAs, signOut } from "../../../test/session";
import { sessionStarted } from "../../../redux/slices/authSlice";
import { mediumChanged } from "../../../redux/slices/mediumSlice";
import type { BranchDetails, OnboardingState } from "../../../types";
import AddBranch from "../AddBranch";
import SettingsPage from "../Settings";

/**
 * After approval, Settings > School details > Edit Profile has a tab per branch: the first is the school's own details, every other branch has its own
 * form (its name, address, contact, UDISE+ code) saved on its own. "Add a branch" opens a page that adds one with its boards and classes.
 */

const place = { addressLine1: "12 MG Road", addressLine2: "", city: "Indore", state: "Madhya Pradesh", pincode: "452010", division: "Indore", district: "Indore", schoolPhone: "7314012345", schoolEmail: "office@ganesha.example", website: "" };
const palasia: BranchDetails = { key: "b1", branchName: "Palasia", ...place, addressLine1: "5 AB Road", pincode: "452001", schoolEmail: "palasia@ganesha.example", udiseCode: "" };

const state = (branchName = "", branches: BranchDetails[] = []): OnboardingState => ({
  approvalStatus: "approved",
  onboarding: { status: "COMPLETED", currentStep: 4, completedSteps: [1, 2, 3, 4], submittedAt: null, resubmittedCount: 0 },
  rejectionReason: null,
  steps: {
    1: {
      schoolName: "Ganesha Public School",
      schoolType: "Private",
      boards: [],
      branchBoards: [],
      lowestClass: "1",
      highestClass: "5",
      approxStudents: 300,
      sessionStartMonth: 4,
      academicYear: { name: "2026-2027", startDate: "2026-04-01", endDate: "2027-03-31", status: "active" },
      udiseCode: "",
      establishedYear: null,
      logoUrl: "",
    },
    2: { ...place, branchName, branches },
    3: { adminName: "Asha", designation: "Principal", designationOther: "", mobile: "9876543210", alternateMobile: "" },
    4: { confirmed: true },
  },
});

function openPage(saved: OnboardingState, extra: Record<string, Handler> = {}, at = "/settings?tab=school&edit=1") {
  signInAs("school_admin");
  const calls = fakeApi({
    "GET /onboarding": () => saved,
    "GET /academics/academic-years/current": () => ({ year: { id: "y1", name: "2026-2027", startDate: "2026-04-01", endDate: "2027-03-31", status: "active" }, needsSetUp: false }),
    ...extra,
  });
  const router = createMemoryRouter(
    [
      { path: "/settings", element: <SettingsPage /> },
      { path: "/settings/branches/new", element: <AddBranch /> },
    ],
    { initialEntries: [at] }
  );
  render(
    <Provider store={store}>
      <AppThemeProvider>
        <ToastProvider>
          <RouterProvider router={router} />
        </ToastProvider>
      </AppThemeProvider>
    </Provider>
  );
  return { calls, router, user: userEvent.setup() };
}

afterEach(() => {
  cleanup();
  for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
  signOut();
  store.dispatch(mediumChanged(null));
  vi.unstubAllGlobals();
});

const writes = (calls: Call[]) => calls.filter((c) => c.method !== "GET" && c.path !== "/auth/me").map((c) => ({ method: c.method, path: c.path, body: c.body }));

describe("Settings > School details with branches", () => {
  it("the school email cannot be changed, in any branch", async () => {
    const { user } = openPage(state("Vijay Nagar", [palasia]));
    expect(await screen.findByLabelText(/School email/)).toBeDisabled();
    await user.click(screen.getByRole("tab", { name: /Palasia/ }));
    expect(screen.getByLabelText(/School email/)).toBeDisabled();
  });

  it("opens on the branch chosen in the top bar", async () => {
    openPage(state("Vijay Nagar", [palasia]));
    const side = (id: string, key: string, name: string) => ({ id, label: "CBSE · English Medium", branch: { key, name, address: name } });
    const mediums = [side("t1", "main", "Vijay Nagar"), side("t2", "b1", "Palasia")];
    store.dispatch(
      sessionStarted({
        user: { id: "u1", name: "Asha Verma", email: "asha@school.example", username: null, role: "school_admin", tenantId: "t1", emailVerifiedAt: null },
        tenant: { id: "t1", name: "Ganesha Public School", approvalStatus: "approved", isActive: true, mediums },
      } as never)
    );
    store.dispatch(mediumChanged("t2"));
    expect(await screen.findByRole("tab", { name: /Palasia/ })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByLabelText(/Branch name/)).toHaveValue("Palasia");
  });

  it("a school with one branch has no tabs, and an Add a branch button", async () => {
    openPage(state());
    expect(await screen.findByLabelText(/School name/)).toHaveValue("Ganesha Public School");
    expect(screen.queryByRole("tablist")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Add a branch/ })).toBeInTheDocument();
  });

  it("another branch's tab changes only that branch, by its key", async () => {
    const { calls, user } = openPage(state("Vijay Nagar", [palasia]), { "PUT /onboarding/branches/b1": (body) => state("Vijay Nagar", [{ ...palasia, ...(body as object) }]) });
    expect(await screen.findByRole("tab", { name: /Vijay Nagar/ })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByLabelText(/Branch name/)).toHaveValue("Vijay Nagar");
    await user.click(screen.getByRole("tab", { name: /Palasia/ }));
    expect(screen.queryByLabelText(/School name/)).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Address line 1/), { target: { value: "9 Race Course Road" } });
    await user.click(screen.getByRole("button", { name: /Save changes/ }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(writes(calls)[0]).toMatchObject({ method: "PUT", path: "/onboarding/branches/b1", body: { branchName: "Palasia", addressLine1: "9 Race Course Road", city: "Indore" } });
    expect((writes(calls)[0].body as Record<string, unknown>).key).toBeUndefined();
  });

  it("says under the box what the server refused", async () => {
    const clash = () =>
      new Response(JSON.stringify({ success: false, message: "Another branch has this name.", code: "BRANCH_NAME_TAKEN", details: [{ path: "branchName", message: "Another branch has this name." }] }), {
        status: 409,
        headers: { "Content-Type": "application/json" },
      });
    const { user } = openPage(state("Vijay Nagar", [palasia]), { "PUT /onboarding/branches/b1": clash });
    await user.click(await screen.findByRole("tab", { name: /Palasia/ }));
    fireEvent.change(screen.getByLabelText(/Branch name/), { target: { value: "Vijay Nagar" } });
    await user.click(screen.getByRole("button", { name: /Save changes/ }));
    expect((await screen.findAllByText("Another branch has this name.")).length).toBeGreaterThan(0);
  });

  it("the first branch's name is sent with the school's details", async () => {
    const { calls, user } = openPage(state("Vijay Nagar", [palasia]), { "PUT /onboarding/profile": () => state("Vijay Nagar Main", [palasia]) });
    fireEvent.change(await screen.findByLabelText(/Branch name/), { target: { value: "Vijay Nagar Main" } });
    await user.click(screen.getByRole("button", { name: /Save changes/ }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(writes(calls)[0]).toMatchObject({ path: "/onboarding/profile", body: { branchName: "Vijay Nagar Main" } });
  });
});

describe("Add a branch", () => {
  const fill = (label: RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

  it("the first time, offers a name for the branch the school has (optional); nothing is sent until the boxes are right", async () => {
    const { calls, user } = openPage(state(), {}, "/settings/branches/new");
    expect(await screen.findByLabelText(/Its name/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Add branch/ }));
    expect(screen.getByLabelText(/Its name/)).toHaveAttribute("placeholder", "Branch 1");
    expect(screen.getByLabelText(/Branch name/)).toHaveAttribute("placeholder", "Branch 2");
    expect(screen.getByText("Enter the street address.")).toBeInTheDocument();
    expect(screen.getByText("Choose the board.")).toBeInTheDocument();
    expect(writes(calls)).toEqual([]);
  });

  it("begins with the first branch's phone and place; the street and PIN code are left to fill in", async () => {
    openPage(state(), {}, "/settings/branches/new");
    expect(await screen.findByLabelText(/City/)).toHaveValue("Indore");
    expect(screen.getByLabelText(/Division/)).toHaveValue("Indore");
    expect(screen.getByLabelText(/District/)).toHaveValue("Indore");
    expect(screen.getByLabelText(/Branch phone/)).toHaveValue("7314012345");
    expect(screen.getByRole("button", { name: /State/ })).toHaveTextContent("Madhya Pradesh");
    expect(screen.getByLabelText(/Street address/)).toHaveValue("");
    expect(screen.getByLabelText(/PIN code/)).toHaveValue("");
    // What is emptied stays empty.
    fill(/City/, "");
    expect(screen.getByLabelText(/City/)).toHaveValue("");
  });

  it("does not ask for the first branch's name once it has one", async () => {
    openPage(state("Vijay Nagar", [palasia]), {}, "/settings/branches/new");
    expect(await screen.findByLabelText(/Branch name/)).toBeInTheDocument();
    expect(screen.queryByLabelText(/Its name/)).not.toBeInTheDocument();
  });

  it("refuses a name another branch has, before sending", async () => {
    const { calls, user } = openPage(state("Vijay Nagar", [palasia]), {}, "/settings/branches/new");
    fill(/Branch name/, (await screen.findByLabelText(/Branch name/)) && "palasia");
    await user.click(screen.getByRole("button", { name: /Add branch/ }));
    expect(screen.getByText("Another branch has this name.")).toBeInTheDocument();
    expect(writes(calls)).toEqual([]);
  });

  it("sends the branch's place and the server's messages land under their boxes", async () => {
    const refused = () =>
      new Response(JSON.stringify({ success: false, message: "Invalid", code: "VALIDATION_ERROR", details: [{ path: "branch.city", message: "Enter the city" }] }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    const { calls, user } = openPage(state("Vijay Nagar", [palasia]), { "POST /onboarding/branches": refused }, "/settings/branches/new");
    await screen.findByLabelText(/Branch name/);
    fill(/Branch name/, "Rau");
    fill(/Street address/, "3 Station Road");
    fill(/PIN code/, "453331");
    fill(/Division/, "Indore");
    fill(/District/, "Indore");
    fill(/City \/ town/, "Rau");
    fill(/Branch phone/, "7314012399");
    // The state is the first branch's already.
    await user.click(screen.getByRole("button", { name: /Choose board/ }));
    await user.click(await screen.findByRole("option", { name: "CBSE" }));
    await user.click(screen.getByRole("button", { name: /Choose medium/ }));
    await user.click(await screen.findByRole("option", { name: "English" }));
    await user.keyboard("{Escape}");
    await user.click(await screen.findByRole("button", { name: "Nursery to 10th" }));
    await user.click(screen.getByRole("button", { name: /Add branch/ }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    const sent = writes(calls)[0];
    expect(sent).toMatchObject({ method: "POST", path: "/onboarding/branches", body: { branch: { branchName: "Rau", city: "Rau", state: "Madhya Pradesh" }, boards: [{ board: "CBSE", mediums: ["English"], plans: [expect.objectContaining({ medium: "English", lowestClass: "Nursery", highestClass: "10" })] }] } });
    expect((sent.body as Record<string, unknown>).mainBranchName).toBeUndefined();
    expect(await screen.findByText("Enter the city")).toBeInTheDocument();
  });
});
