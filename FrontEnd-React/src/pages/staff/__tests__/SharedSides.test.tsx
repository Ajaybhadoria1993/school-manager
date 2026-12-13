import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { RouterProvider, createMemoryRouter } from "react-router";
import { ToastProvider } from "../../../components/ui/toast-context";
import { useMedium } from "../../../hooks/useMedium";
import { usePermissionRefresh } from "../../../hooks/usePermissionRefresh";
import { allApiSlices } from "../../../redux/api/apiRoot";
import { sessionStarted, signedOut } from "../../../redux/slices/authSlice";
import { mediumChanged } from "../../../redux/slices/mediumSlice";
import store from "../../../redux/store";
import { fakeApi, type Handler } from "../../../test/fakeApi";
import StaffAddPage from "../StaffAdd";

/**
 * One person for two boards or branches (2026-12-05): the school admin ticks the others in Add staff (and Add teacher), a teacher or staff
 * member who works on two gets the switch in the top bar, and what they may do is read again for the side they open.
 */

const SIDES = [
  { id: "t1", label: "CBSE · English Medium" },
  { id: "s2", label: "MP Board · Hindi Medium" },
];

function signIn(role: string, mediums: typeof SIDES = SIDES) {
  store.dispatch(
    sessionStarted({
      user: { id: "u1", name: "Asha Verma", email: "asha@school.example", username: null, role, tenantId: "t1", emailVerifiedAt: null, permissions: ["calendar.view"] },
      tenant: { id: "t1", name: "Sunrise", approvalStatus: "approved", isActive: true, mediums },
    } as never)
  );
}

function open(handlers: Record<string, Handler> = {}) {
  const calls = fakeApi({
    "POST /staff/members": (body) => ({ id: "new-staff", name: "Asha Rao", ...(body as object), login: null, invite: { email: "asha@school.example", inviteExpiresAt: "2026-12-29T10:00:00.000Z", emailSent: true } }),
    ...handlers,
  });
  const router = createMemoryRouter([{ path: "/staff/new", element: <StaffAddPage /> }], { initialEntries: ["/staff/new"] });
  render(
    <Provider store={store}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </Provider>
  );
  return { calls, user: userEvent.setup() };
}

afterEach(() => {
  cleanup();
  act(() => void store.dispatch(mediumChanged(null)));
  store.dispatch(signedOut());
  for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
  vi.unstubAllGlobals();
});

async function fill(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: /Role/ }));
  await user.click(await screen.findByRole("option", { name: "Receptionist" }));
  await user.type(screen.getByLabelText(/^Name/), "Asha Rao");
  await user.type(screen.getByLabelText(/^Email/), "asha@school.example");
  await user.type(screen.getByLabelText(/^Mobile number/), "9876543210");
}

describe("Add staff in a school with two boards", () => {
  it("offers the other board to the school admin and sends the ticked one", async () => {
    signIn("school_admin");
    const { calls, user } = open();
    const box = await screen.findByRole("checkbox", { name: "MP Board · Hindi Medium" });
    expect(box).not.toBeChecked();
    // The board being added on is not a choice.
    expect(screen.queryByRole("checkbox", { name: "CBSE · English Medium" })).not.toBeInTheDocument();
    await fill(user);
    await user.click(box);
    await user.click(screen.getByRole("button", { name: "Add staff" }));
    await screen.findByText("Asha Rao is added");
    expect(calls.find((c) => c.method === "POST")?.body).toMatchObject({ mediumIds: ["s2"] });
  });

  it("without login access the boxes are off and nothing is sent for them", async () => {
    signIn("school_admin");
    const { calls, user } = open();
    await fill(user);
    await user.click(screen.getByRole("checkbox", { name: "MP Board · Hindi Medium" }));
    await user.click(screen.getByRole("checkbox", { name: "Give login access" }));
    expect(screen.getByRole("checkbox", { name: "MP Board · Hindi Medium" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Add staff" }));
    await screen.findByText("Asha Rao is added");
    expect(calls.find((c) => c.method === "POST")?.body).not.toHaveProperty("mediumIds");
  });

  it("offers nothing in a school with one board, or to a person who is not the school admin", async () => {
    signIn("school_admin", []);
    open();
    await screen.findByRole("heading", { name: "Add staff" });
    expect(screen.queryByText("Also works in")).not.toBeInTheDocument();
    cleanup();
    signIn("receptionist");
    open();
    await screen.findByRole("heading", { name: "Add staff" });
    expect(screen.queryByText("Also works in")).not.toBeInTheDocument();
  });
});

describe("a person who works on two boards", () => {
  function Switch() {
    usePermissionRefresh();
    const { mediums } = useMedium();
    return <p>{mediums.map((m) => m.label).join(", ")}</p>;
  }

  it("gets the switch, and what they may do is read again for the board they open", async () => {
    signIn("receptionist");
    const calls = fakeApi({
      "GET /auth/me": () => ({
        user: { id: "u1", name: "Asha Verma", email: "asha@school.example", username: null, role: "receptionist", tenantId: "t1", emailVerifiedAt: null, permissions: ["calendar.view", "students.view"] },
        tenant: { id: "t1", name: "Sunrise", approvalStatus: "approved", isActive: true, mediums: SIDES },
      }),
    });
    render(
      <Provider store={store}>
        <Switch />
      </Provider>
    );
    expect(screen.getByText("CBSE · English Medium, MP Board · Hindi Medium")).toBeInTheDocument();
    expect(calls).toHaveLength(0);
    act(() => void store.dispatch(mediumChanged("s2")));
    await waitFor(() => expect(store.getState().auth.user?.permissions).toEqual(["calendar.view", "students.view"]));
  });
});
