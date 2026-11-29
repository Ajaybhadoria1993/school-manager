import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { Provider } from "react-redux";
import { RouterProvider, createMemoryRouter } from "react-router";
import { ToastProvider } from "../../../components/ui/toast-context";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import { fakeApi, type Handler } from "../../../test/fakeApi";
import { signInAs, signOut } from "../../../test/session";
import type { ChildBus, ChildDetail } from "../../../types";
import ChildPage from "../ChildPage";

// The map itself (Leaflet) needs a real browser; what is tested is what the parent's page gives it and says.
vi.mock("../../../components/transport/LiveMap", () => ({
  LiveMap: (props: { vehicles: { item: { number: string }; stamped: { position: { lat: number; lng: number } } }[]; follow?: boolean }) => (
    <div data-testid="map" data-follow={String(props.follow)}>
      {props.vehicles.map((v) => `${v.item.number}@${v.stamped.position.lat},${v.stamped.position.lng}`).join(";")}
    </div>
  ),
}));

/** A parent's page of one child: the school bus, shown, and asked for, only when the school allowed it. */

const ASHA: ChildDetail = {
  id: "s1",
  name: "Asha Verma",
  firstName: "Asha",
  lastName: "Verma",
  admissionNumber: "ADM-2026-0001",
  gender: "Female",
  dateOfBirth: "2018-05-14",
  admissionDate: "2026-04-01",
  bloodGroup: null,
  category: null,
  place: { className: "Class 5", sectionName: "A", rollNumber: 12, label: "Class 5 - A" },
  classTeacher: { name: "Meena Singh" },
  address: { line1: "12 MG Road", line2: null, city: "Bhopal", state: "Madhya Pradesh", pincode: "462001" },
  previousSchool: null,
  records: {},
  guardians: [],
};

const BUS: ChildBus = {
  assigned: true,
  route: { name: "Route 1", morningStart: "07:00", afternoonStart: "14:15" },
  stop: { name: "Arera Colony", pickupTime: "07:10", dropTime: "14:40", fee: 900 },
  vehicle: { number: "Bus 1", registrationNumber: "MP09 AB 1234" },
  driver: { name: "Ramesh Yadav", mobile: "9876543210" },
  attendant: null,
  tracking: { enabled: true, live: { lat: 23.26, lng: 77.41, speedKmph: 28.4, heading: 90, recordedAt: "2026-11-19T08:00:00.000Z", ageSeconds: 4 }, lastSeenSeconds: 4 },
};

function openPage(permissions: string[], extra: Record<string, Handler> = {}) {
  signInAs("parent", permissions);
  const calls = fakeApi({ "GET /parent/children/s1": () => ASHA, "GET /parent/children/s1/bus": () => BUS, ...extra });
  const router = createMemoryRouter([{ path: "/my-children/:id", element: <ChildPage /> }], { initialEntries: ["/my-children/s1"] });
  render(
    <Provider store={store}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </Provider>,
  );
  return calls;
}
const bus = () => screen.findByRole("region", { name: "School bus" });

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  signOut();
  for (const slice of allApiSlices) store.dispatch(slice.util.resetApiState());
});

describe("the child's school bus", () => {
  it("says the child is not on a route, and what to do", async () => {
    openPage(["child.transport"], { "GET /parent/children/s1/bus": () => ({ assigned: false }) });
    expect(await within(await bus()).findByText(/not on a school bus route/)).toBeInTheDocument();
  });

  it("shows the route, the stop and its times, the vehicle, and who drives with a number to call", async () => {
    openPage(["child.transport"]);
    const card = await bus();
    expect(await within(card).findByText("Route 1")).toBeInTheDocument();
    expect(within(card).getByText("Bus 1 · MP09 AB 1234")).toBeInTheDocument();
    expect(within(card).getByText("Arera Colony")).toBeInTheDocument();
    expect(within(card).getByText("Picks up 7:10 am · Drops 2:40 pm")).toBeInTheDocument();
    expect(within(card).getByRole("link", { name: "Call Ramesh Yadav" })).toHaveAttribute("href", "tel:9876543210");
    // No attendant on this route.
    expect(within(card).getByText("None yet")).toBeInTheDocument();
  });

  it("while the bus is live it says so with its speed and shows a map that follows it", async () => {
    openPage(["child.transport"]);
    const card = await bus();
    expect(await within(card).findByText("On the way")).toBeInTheDocument();
    expect(within(card).getByText(/28 km\/h · updated just now/)).toBeInTheDocument();
    const map = await within(card).findByTestId("map");
    expect(map).toHaveTextContent("Bus 1@23.26,77.41");
    expect(map).toHaveAttribute("data-follow", "true");
  });

  it("when the bus is not out it shows no map and no place, only when it was last seen", async () => {
    openPage(["child.transport"], { "GET /parent/children/s1/bus": () => ({ ...BUS, tracking: { enabled: true, live: null, lastSeenSeconds: 3 * 3600 } }) });
    const card = await bus();
    expect(await within(card).findByText("Not running now")).toBeInTheDocument();
    expect(within(card).getByText("Last seen 3 hr ago.")).toBeInTheDocument();
    expect(within(card).queryByTestId("map")).not.toBeInTheDocument();
  });

  it("a bus whose driver has not started a trip is 'Not started', and one with tracking off says the school has not turned it on", async () => {
    openPage(["child.transport"], { "GET /parent/children/s1/bus": () => ({ ...BUS, tracking: { enabled: true, live: null, lastSeenSeconds: null } }) });
    expect(await within(await bus()).findByText("Not started")).toBeInTheDocument();
    cleanup();
    for (const slice of allApiSlices) store.dispatch(slice.util.resetApiState());
    openPage(["child.transport"], { "GET /parent/children/s1/bus": () => ({ ...BUS, tracking: { enabled: false, live: null, lastSeenSeconds: null } }) });
    const card = await bus();
    expect(await within(card).findByText("Tracking is off")).toBeInTheDocument();
    expect(within(card).queryByTestId("map")).not.toBeInTheDocument();
  });

  it("a stop the school renamed since is not made up: the page says the school will tell the stop", async () => {
    openPage(["child.transport"], { "GET /parent/children/s1/bus": () => ({ ...BUS, stop: null }) });
    const card = await bus();
    expect(await within(card).findByText("The school will tell you the stop")).toBeInTheDocument();
    // With no stop the route's own times are what is known.
    expect(within(card).getByText("Leaves 7:00 am · Back 2:15 pm")).toBeInTheDocument();
  });

  it("says why when the school's server refuses", async () => {
    openPage(["child.transport"], { "GET /parent/children/s1/bus": () => new Response(JSON.stringify({ success: false, message: "Student not found" }), { status: 404, headers: { "Content-Type": "application/json" } }) });
    expect(await within(await bus()).findByText("Student not found")).toBeInTheDocument();
  });
});

describe("what the school allowed", () => {
  it("without the permission the page shows no bus and does not ask the server for it", async () => {
    const calls = openPage(["child.attendance"]);
    await screen.findByRole("heading", { name: "Asha Verma", level: 1 });
    expect(screen.queryByRole("region", { name: "School bus" })).not.toBeInTheDocument();
    expect(calls.some((c) => c.path.endsWith("/bus"))).toBe(false);
  });
});
