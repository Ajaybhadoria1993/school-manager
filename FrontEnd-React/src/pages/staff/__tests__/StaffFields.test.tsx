import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { RouterProvider, createMemoryRouter } from "react-router";
import { ToastProvider } from "../../../components/ui/toast-context";
import { DEFAULT_STAFF_RULES } from "../../../constants/staffFields";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import { fakeApi, type Handler } from "../../../test/fakeApi";
import { signInAs, signOut } from "../../../test/session";
import type { StaffMember, StaffSettings } from "../../../types";
import StaffAddPage from "../StaffAdd";
import StaffDetailPage from "../StaffDetail";
import StaffDirectoryPage from "../StaffDirectory";
import StaffEditPage from "../StaffEdit";
import StaffFieldsPage from "../StaffFields";

const PAN = { key: "c_pan00001", label: "PAN number", type: "text" as const, options: [], mode: "required" as const };

/** A school that does not ask the gender or the PIN code, needs the date of birth, and keeps a PAN number of its own. */
const SETTINGS: StaffSettings = {
  fields: { ...DEFAULT_STAFF_RULES, gender: "hidden", pincode: "hidden", dateOfBirth: "required" },
  customFields: [PAN],
};

const ASHA: StaffMember = {
  id: "asha",
  name: "Asha Rao",
  role: "librarian",
  roleLabel: "Librarian",
  roleOther: null,
  alsoTeacher: false,
  isTeacher: false,
  subjectIds: [],
  email: null,
  mobile: "9876543210",
  gender: null,
  dateOfBirth: "1990-04-01",
  address: { line1: null, city: null, state: null, pincode: null },
  designation: null,
  employeeCode: null,
  joiningDate: null,
  status: "active",
  login: null,
  custom: { c_pan00001: "ABCDE1234F" },
};

function openPage(path: string, extra: Record<string, Handler> = {}) {
  signInAs("school_admin");
  const calls = fakeApi({
    "GET /staff/members/settings": () => SETTINGS,
    "PUT /staff/members/settings": (body) => ({ ...SETTINGS, ...(body as object) }),
    "GET /staff/members/asha": () => ASHA,
    "PATCH /staff/members/asha": (body) => ({ ...ASHA, ...(body as object) }),
    ...extra,
  });
  const router = createMemoryRouter(
    [
      { path: "/staff", element: <StaffDirectoryPage /> },
      { path: "/staff/fields", element: <StaffFieldsPage /> },
      { path: "/staff/new", element: <StaffAddPage /> },
      { path: "/staff/:id", element: <StaffDetailPage /> },
      { path: "/staff/:id/edit", element: <StaffEditPage /> },
    ],
    { initialEntries: [path] }
  );
  render(
    <Provider store={store}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </Provider>
  );
  return { calls, router, user: userEvent.setup() };
}

afterEach(() => {
  cleanup();
  signOut();
  for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
  vi.unstubAllGlobals();
});

describe("Staff > Manage fields", () => {
  it("shows the form's details and the school's own fields, and one Save sends only what changed", async () => {
    const { calls, router, user } = openPage("/staff/fields", { "GET /staff/members": () => ({ items: [], counts: { active: 0, invited: 0, inactive: 0 }, summary: { alsoTeach: 0, withoutLogin: 0 } }) });
    const form = await screen.findByRole("region", { name: "Add staff form" });
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    await user.click(within(form).getByRole("button", { name: "Show the form" }));
    // The name and the role are always asked; the mobile number is a detail like the rest.
    expect(within(form).getByRole("switch", { name: "Mobile number asked" })).toBeEnabled();
    for (const name of ["Name", "Role"]) expect(within(form).getByRole("switch", { name: `${name} asked` })).toBeDisabled();
    expect(within(form).getByRole("switch", { name: "Gender asked" })).not.toBeChecked();
    expect(within(form).getByText("PAN number")).toBeInTheDocument();

    await user.click(within(form).getByRole("switch", { name: "Joining date asked" }));
    await user.click(within(form).getByRole("switch", { name: "Email mandatory" }));
    await user.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(calls.some((c) => c.method === "PUT")).toBe(true));
    expect(calls.find((c) => c.method === "PUT")!.body).toEqual({ fields: { email: "required", joiningDate: "hidden" } });
    // Saved: back on the Staff list, without the question about leaving.
    await waitFor(() => expect(router.state.location.pathname).toBe("/staff"));
    expect(screen.queryByText("Leave without saving?")).not.toBeInTheDocument();
  });

  it("adds a field of the school's own", async () => {
    const { calls, user } = openPage("/staff/fields");
    const form = await screen.findByRole("region", { name: "Add staff form" });
    await user.click(within(form).getByRole("button", { name: "Add your own field" }));
    const dialog = await screen.findByRole("dialog");
    // A name of a usual detail is refused.
    await user.type(within(dialog).getByLabelText(/^Name of the field/), "Designation");
    await user.click(within(dialog).getByRole("button", { name: "Add the field" }));
    expect(within(dialog).getByText("There is already a field called Designation")).toBeInTheDocument();
    await user.clear(within(dialog).getByLabelText(/^Name of the field/));
    await user.type(within(dialog).getByLabelText(/^Name of the field/), "Blood group");
    await user.click(within(dialog).getByRole("button", { name: "Add the field" }));
    await user.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(calls.some((c) => c.method === "PUT")).toBe(true));
    const sent = calls.find((c) => c.method === "PUT")!.body as { customFields: { label: string; mode: string }[] };
    expect(sent.customFields.map((f) => [f.label, f.mode])).toEqual([
      ["PAN number", "required"],
      ["Blood group", "optional"],
    ]);
  });
});

describe("The staff forms follow the school's fields", () => {
  it("the Staff list has the way to Manage fields", async () => {
    openPage("/staff", { "GET /staff/members": () => ({ items: [], counts: { active: 0, invited: 0, inactive: 0 }, summary: { alsoTeach: 0, withoutLogin: 0 } }) });
    expect(await screen.findByRole("link", { name: "Manage fields" })).toHaveAttribute("href", "/staff/fields");
  });

  it("Add staff leaves out what is not asked, needs what is mandatory, and sends the school's own answers", async () => {
    const { calls, user } = openPage("/staff/new", { "POST /staff/members": () => ({ ...ASHA, id: "new" }) });
    expect(await screen.findByLabelText(/^PAN number/)).toBeInTheDocument();
    expect(screen.queryByText("Gender")).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/^PIN code/)).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Manage fields" })).toHaveAttribute("href", "/staff/fields");

    await user.type(screen.getByLabelText(/^Name/), "Ravi Menon");
    await user.type(screen.getByLabelText(/^Mobile number/), "9800099999");
    await user.click(screen.getByRole("button", { name: "Add staff" }));
    expect(await screen.findByText("Enter the date of birth")).toBeInTheDocument();
    expect(screen.getByText("Enter the PAN number")).toBeInTheDocument();
    expect(calls.some((c) => c.method === "POST")).toBe(false);
  });

  it("Change staff opens with the answers and sends a change of one", async () => {
    const { calls, user } = openPage("/staff/asha/edit");
    const box = await screen.findByLabelText(/^PAN number/);
    expect(box).toHaveValue("ABCDE1234F");
    expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled();
    await user.clear(box);
    await user.type(box, "PQRST9876K");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => expect(calls.some((c) => c.method === "PATCH")).toBe(true));
    expect((calls.find((c) => c.method === "PATCH")!.body as { custom: object }).custom).toEqual({ c_pan00001: "PQRST9876K" });
  });

  it("the person's page shows the school's own answers, and not what it does not ask", async () => {
    openPage("/staff/asha");
    const own = await screen.findByRole("region", { name: "Your own fields" });
    expect(within(own).getByText("ABCDE1234F")).toBeInTheDocument();
    const personal = screen.getByRole("region", { name: "Personal" });
    expect(within(personal).queryByText("Gender")).not.toBeInTheDocument();
    expect(within(personal).getByText("Date of birth")).toBeInTheDocument();
  });
});
