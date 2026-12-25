import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router";
import { ToastProvider } from "../../../components/ui/toast-context";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import { fakeApi } from "../../../test/fakeApi";
import RoleChangesPage from "../RoleChanges";

const ROW = { id: "r1", school: "Sunrise Public School", schoolId: "t1", admin: "Asha Verma", email: "asha@school.example", from: "Principal", to: "Director", reason: "Board decision", status: "pending", note: null, createdAt: "2026-12-20T10:00:00.000Z", decidedAt: null };

function open() {
  const calls = fakeApi({
    "GET /tenants/role-changes": () => ({ items: [ROW] }),
    "POST /tenants/role-changes/r1/approve": () => ({ ...ROW, status: "approved" }),
    "POST /tenants/role-changes/r1/reject": () => ({ ...ROW, status: "rejected" }),
  });
  render(
    <Provider store={store}>
      <ToastProvider>
        <MemoryRouter>
          <RoleChangesPage />
        </MemoryRouter>
      </ToastProvider>
    </Provider>
  );
  return { calls, user: userEvent.setup() };
}

afterEach(() => {
  cleanup();
  for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
  vi.unstubAllGlobals();
});

describe("Role changes (super admin)", () => {
  it("shows the school, who asked, the change and the reason; Approve asks first", async () => {
    const { calls, user } = open();
    expect(await screen.findByText("Sunrise Public School")).toBeInTheDocument();
    for (const text of ["Asha Verma", "Board decision", "Principal", "Director"]) expect(screen.getByText(text)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Approve Sunrise Public School" }));
    const ask = await screen.findByRole("dialog", { name: "Approve this role change?" });
    expect(calls.some((c) => c.method === "POST")).toBe(false);
    await user.click(within(ask).getByRole("button", { name: "Approve" }));
    await waitFor(() => expect(calls.some((c) => c.path === "/tenants/role-changes/r1/approve")).toBe(true));
  });

  it("Reject needs a reason", async () => {
    const { calls, user } = open();
    await user.click(await screen.findByRole("button", { name: "Reject Sunrise Public School" }));
    const ask = await screen.findByRole("dialog", { name: "Reject this role change?" });
    const reject = within(ask).getByRole("button", { name: "Reject" });
    // 2026-12-24: the button is not switched off; pressed without a reason it says so and sends nothing.
    expect(reject).toBeEnabled();
    await user.click(reject);
    expect(await within(ask).findByRole("alert")).toHaveTextContent("Write the reason");
    expect(calls.some((c) => c.path === "/tenants/role-changes/r1/reject")).toBe(false);
    await user.type(within(ask).getByLabelText("Reason"), "Send the papers");
    await user.click(reject);
    await waitFor(() => expect(calls.find((c) => c.path === "/tenants/role-changes/r1/reject")?.body).toEqual({ reason: "Send the papers" }));
  });
});
