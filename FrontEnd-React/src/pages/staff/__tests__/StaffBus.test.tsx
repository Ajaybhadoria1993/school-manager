import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { RouterProvider, createMemoryRouter } from "react-router";
import { ToastProvider } from "../../../components/ui/toast-context";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import { fakeApi, type Call, type Handler } from "../../../test/fakeApi";
import { signInAs, signOut } from "../../../test/session";
import type { BusChoice, StaffMember } from "../../../types";
import StaffEditPage from "../StaffEdit";

/** The school bus of a staff member, given on their Change page with the page's own Save (2026-12-15, owner). */
const ASHA: StaffMember = {
  id: "asha",
  name: "Asha Rao",
  role: "receptionist",
  roleLabel: "Receptionist",
  roleOther: null,
  alsoTeacher: false,
  isTeacher: false,
  subjectIds: [],
  email: "asha@school.example",
  mobile: "9876543210",
  gender: "Female",
  dateOfBirth: null,
  address: { line1: "5 MG Road", city: "Bhopal", state: "Madhya Pradesh", pincode: "462001" },
  designation: "Front desk",
  employeeCode: "S-1",
  joiningDate: null,
  status: "active",
  login: { username: "asha.rao_41", email: null, isActive: true, pending: false },
};
const ROUTES: BusChoice[] = [
  { id: "r1", name: "Arera Colony to School", vehicle: "BUS 1", stops: ["Arera Colony", "Shahpura"] },
  { id: "r2", name: "Kolar Road to School", vehicle: null, stops: [] },
];

function openPage(extra: Record<string, Handler> = {}) {
  signInAs("school_admin");
  const calls = fakeApi({
    "GET /staff/members/asha": () => ASHA,
    "PATCH /staff/members/asha": (body) => ({ ...ASHA, ...(body as object) }),
    "GET /staff/bus-choices": () => ({ items: ROUTES }),
    "GET /staff/members/asha/bus": () => ({ bus: null }),
    "PUT /staff/members/asha/bus": (body) => ({ bus: (body as { routeId: string | null }).routeId ? { routeId: "r1", routeName: "Arera Colony to School", vehicle: "BUS 1" } : null }),
    ...extra,
  });
  const router = createMemoryRouter(
    [
      { path: "/staff/:id/edit", element: <StaffEditPage /> },
      { path: "/staff", element: <p>All staff</p> },
      { path: "/staff/:id", element: <p>One staff member</p> },
    ],
    { initialEntries: ["/staff/asha/edit"] }
  );
  render(
    <Provider store={store}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </Provider>
  );
  return { calls, user: userEvent.setup() };
}
const sent = (calls: Call[], method: string, path: string) => calls.filter((c) => c.method === method && c.path === path);

afterEach(() => {
  cleanup();
  signOut();
  for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
});

describe("Change staff > School bus", () => {
  it("gives a staff member a route: the route's stops are shown, no boarding stop is asked, and Save changes sends only the bus", async () => {
    const { calls, user } = openPage();
    const toggle = await screen.findByRole("switch", { name: "School bus needed" });
    const save = screen.getByRole("button", { name: "Save changes" });
    expect(save).toBeDisabled();
    await user.click(toggle);
    await user.click(screen.getByRole("button", { name: /Route/ }));
    await user.click(await screen.findByRole("option", { name: "Arera Colony to School · BUS 1" }));
    expect(screen.queryByRole("button", { name: /Boarding stop/ })).not.toBeInTheDocument();
    expect(within(screen.getByRole("list", { name: "Stops on this route" })).getAllByRole("listitem").map((s) => s.textContent)).toEqual(["1Arera Colony", "2Shahpura"]);
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    await screen.findByText("One staff member");
    expect(sent(calls, "PUT", "/staff/members/asha/bus")[0].body).toEqual({ routeId: "r1" });
    expect(sent(calls, "PATCH", "/staff/members/asha")).toHaveLength(0);
  });

  it("starts on the bus the person has, and switching it off takes them off the bus", async () => {
    const { calls, user } = openPage({ "GET /staff/members/asha/bus": () => ({ bus: { routeId: "r1", routeName: "Arera Colony to School", vehicle: "BUS 1" } }) });
    const toggle = await screen.findByRole("switch", { name: "School bus needed" });
    expect(await screen.findByRole("list", { name: "Stops on this route" })).toBeInTheDocument();
    await user.click(toggle);
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    await screen.findByText("One staff member");
    expect(sent(calls, "PUT", "/staff/members/asha/bus")[0].body).toEqual({ routeId: null });
  });

  it("the bus switched on with no route chosen is not saved", async () => {
    const { calls, user } = openPage();
    await user.click(await screen.findByRole("switch", { name: "School bus needed" }));
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(await screen.findAllByText("Choose the route")).not.toHaveLength(0);
    expect(sent(calls, "PUT", "/staff/members/asha/bus")).toHaveLength(0);
  });
});
