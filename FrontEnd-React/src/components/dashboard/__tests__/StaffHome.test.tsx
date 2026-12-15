import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router";
import { ToastProvider } from "../../ui/toast-context";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import { fakeApi } from "../../../test/fakeApi";
import { signInAs, signOut } from "../../../test/session";
import { StaffHome } from "../StaffHome";

vi.mock("../../transport/LiveMap", () => ({ LiveMap: () => null }));
vi.mock("../MyAttendanceCard", () => ({ MyAttendanceCard: () => <div>attendance card</div> }));

const TRIP = { isDriver: true, message: null, vehicles: [{ id: "v1", number: "BUS 1", registrationNumber: "MP33 MB 5521", routes: [], plan: [], from: null, driver: { name: "Hemant", mobile: "9234234324" }, students: 0, speedLimitKmph: 40, position: null }], givenAway: [], drivers: [], running: null };

function open(roleLabel: string) {
  signInAs("staff", undefined, { roleLabel, name: "Hemant" });
  const calls = fakeApi({ "GET /transport/my-trip": () => TRIP });
  render(
    <Provider store={store}>
      <ToastProvider>
        <MemoryRouter>
          <StaffHome />
        </MemoryRouter>
      </ToastProvider>
    </Provider>
  );
  return calls;
}

afterEach(() => {
  cleanup();
  signOut();
  for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
});

describe("the staff home", () => {
  it("a driver sees My trip first, with Start trip", async () => {
    open("Driver");
    expect(await screen.findByRole("region", { name: "My trip" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Start trip" })).toBeInTheDocument();
  });

  it("another staff post has no My trip and does not ask for it", async () => {
    const calls = open("Librarian");
    expect(await screen.findByText("About you")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "My trip" })).not.toBeInTheDocument();
    expect(calls.filter((c) => c.path === "/transport/my-trip")).toHaveLength(0);
  });
});
