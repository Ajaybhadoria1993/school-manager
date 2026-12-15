import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { Provider } from "react-redux";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import { fakeApi } from "../../../test/fakeApi";
import { signInAs, signOut } from "../../../test/session";
import type { MyBus } from "../../../types";
import { MyBusPanel } from "../MyBusPanel";

vi.mock("../LiveMap", () => ({ LiveMap: ({ vehicles }: { vehicles: { item: { number: string } }[] }) => <div aria-label="Map of the bus">pin {vehicles[0].item.number}</div> }));

const ROUTE = {
  name: "Arera Colony to School",
  from: "Arera Colony",
  to: "School",
  morningStart: "07:10",
  afternoonStart: "14:30",
  stops: [
    { name: "Arera Colony", pickupTime: "07:10", dropTime: "14:40" },
    { name: "Shahpura", pickupTime: "07:25", dropTime: null },
  ],
};
const BASE: MyBus = {
  assigned: true,
  route: ROUTE,
  vehicle: { number: "BUS 1", registrationNumber: "MP33 MB 5521" },
  driver: { name: "Hemant", mobile: "9234234324" },
  attendant: null,
  tracking: { enabled: true, live: null, lastSeenSeconds: 3 * 3600, paused: null },
};
const LIVE: MyBus = { ...BASE, tracking: { enabled: true, live: { lat: 23.26, lng: 77.41, speedKmph: 22, heading: 90, recordedAt: new Date().toISOString(), ageSeconds: 4 }, lastSeenSeconds: 4, paused: null } };

function open(bus: MyBus | { assigned: false }) {
  signInAs("teacher");
  fakeApi({ "GET /transport/my-bus": () => bus });
  render(
    <Provider store={store}>
      <MyBusPanel />
    </Provider>
  );
}

afterEach(() => {
  cleanup();
  signOut();
  for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
});

describe("My bus (a teacher or a staff member who rides a school bus)", () => {
  it("says so when the school has given no bus", async () => {
    open({ assigned: false });
    expect(await screen.findByText("No school bus has been given to you")).toBeInTheDocument();
    expect(screen.queryByLabelText("Map of the bus")).not.toBeInTheDocument();
  });

  it("shows the bus, the route, the driver and the stops with their times, and the bus on the map while it is live", async () => {
    open(LIVE);
    expect(await screen.findByText("BUS 1 · MP33 MB 5521")).toBeInTheDocument();
    expect(screen.getByText("Arera Colony to School")).toBeInTheDocument();
    expect(screen.getByText("Leaves school")).toBeInTheDocument();
    expect(screen.getByText("Hemant")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Call Hemant" })).toHaveAttribute("href", "tel:9234234324");
    const stops = within(screen.getByRole("region", { name: "Stops" })).getAllByRole("listitem");
    expect(stops.map((s) => s.textContent)).toEqual(["1Arera Colony7:10 AM · drop 2:40 PM", "2Shahpura7:25 AM"]);
    expect(screen.getByRole("status")).toHaveTextContent("Live now · 22 km/h");
    expect(screen.getByLabelText("Map of the bus")).toHaveTextContent("pin BUS 1");
  });

  it("a bus that is not on the road shows no pin, only when it was last seen", async () => {
    open(BASE);
    expect(await screen.findByRole("status")).toHaveTextContent("Not on the road now · last seen 3 hours ago");
    expect(screen.queryByLabelText("Map of the bus")).not.toBeInTheDocument();
    expect(screen.getByText("The bus shows here on the map while it is on the road.")).toBeInTheDocument();
  });

  it("a bus with no driver link says tracking is not on", async () => {
    open({ ...BASE, tracking: { enabled: false, live: null, lastSeenSeconds: null, paused: null } });
    expect(await screen.findByRole("status")).toHaveTextContent("Tracking is not on for this bus");
  });
});
