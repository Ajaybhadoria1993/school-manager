import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { RouterProvider, createMemoryRouter } from "react-router";
import { ToastProvider } from "../../../components/ui/toast-context";
import { clock, paperWords } from "../../../utils/transport";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import { fakeApi, type Call, type Handler } from "../../../test/fakeApi";
import { clockOf } from "../../../test/clock";
import { signInAs, signOut } from "../../../test/session";
import type { CrewMember, RouteRiders, StudentChoice, TransportRoute, TransportSummary, UserRole, Vehicle } from "../../../types";
import DriversPage from "../Drivers";
import RoutesPage from "../Routes";
import VehiclesPage from "../Vehicles";

const paper = (key: string, label: string, status: "ok" | "soon" | "expired" | "missing", expiry: string | null, daysLeft: number | null) => ({ key, label, expiry, status, daysLeft });
const BUS: Vehicle = {
  id: "v1",
  number: "Bus 1",
  registrationNumber: "MP09 AB 1234",
  type: "bus",
  typeLabel: "Bus",
  seats: 40,
  model: "Tata Starbus",
  insuranceExpiry: "2027-06-30",
  fitnessExpiry: "2026-11-20",
  pollutionExpiry: "2026-11-07",
  permitExpiry: null,
  notes: null,
  isActive: true,
  driverId: "d1",
  driver: { id: "d1", name: "Ramesh Yadav", mobile: "9876543210", isActive: true },
  trackingOn: false,
  speedLimitKmph: null,
  papers: [
    paper("insuranceExpiry", "Insurance", "ok", "2027-06-30", 232),
    paper("fitnessExpiry", "Fitness certificate", "soon", "2026-11-20", 10),
    paper("pollutionExpiry", "Pollution (PUC)", "expired", "2026-11-07", -3),
    paper("permitExpiry", "Permit", "missing", null, null),
  ],
  routes: ["Arera Colony to School"],
};
const RAMESH: CrewMember = {
  id: "d1",
  name: "Ramesh Yadav",
  role: "driver",
  mobile: "9876543210",
  email: "ramesh@example.com",
  vehicle: { id: "v1", number: "Bus 1" },
  emergencyMobile: "9876500000",
  licenseNumber: "MP0920110012345",
  licenseExpiry: "2026-11-15",
  license: paper("licenseExpiry", "Licence", "soon", "2026-11-15", 5),
  address: null,
  joiningDate: "2024-04-01",
  notes: null,
  isActive: true,
  routes: ["Arera Colony to School"],
  appLogin: { state: "none", staffId: null, email: null },
};
const SUNITA: CrewMember = { ...RAMESH, id: "d2", name: "Sunita Bai", role: "attendant", mobile: "9876543211", email: null, vehicle: null, emergencyMobile: null, licenseNumber: null, licenseExpiry: null, license: null, joiningDate: null, routes: [] };
const MOHAN: CrewMember = { ...RAMESH, id: "d3", name: "Mohan Lal", mobile: "9811122233", email: null, vehicle: null, emergencyMobile: null, licenseNumber: null, licenseExpiry: null, license: null, joiningDate: null, routes: [] };
const ROUTE: TransportRoute = {
  id: "r1",
  name: "Arera Colony to School",
  from: "Arera Colony",
  to: "School",
  vehicleId: "v1",
  vehicle: { id: "v1", number: "Bus 1", registrationNumber: "MP09 AB 1234", seats: 40, isActive: true },
  driverId: "d1",
  driver: { id: "d1", name: "Ramesh Yadav", mobile: "9876543210", isActive: true },
  cover: null,
  attendantId: null,
  attendant: null,
  morningStart: "07:00",
  afternoonStart: "14:30",
  stops: [
    { name: "Arera Colony", pickupTime: "07:10", dropTime: "14:40", fee: 800 },
    { name: "Shahpura", pickupTime: "07:25", dropTime: null, fee: null },
  ],
  notes: null,
  isActive: true,
  riders: 1,
};
const SUMMARY: TransportSummary = {
  vehicles: { total: 1, seats: 40, inactive: 0 },
  drivers: { total: 1, attendants: 1 },
  routes: { total: 1, stops: 2, withoutVehicle: 0, withoutDriver: 0 },
  attention: [
    { kind: "vehicle", id: "v1", who: "Bus 1 (MP09 AB 1234)", what: "Pollution (PUC)", expiry: "2026-11-07", status: "expired", daysLeft: -3 },
    { kind: "vehicle", id: "v1", who: "Bus 1 (MP09 AB 1234)", what: "Fitness certificate", expiry: "2026-11-20", status: "soon", daysLeft: 10 },
    { kind: "driver", id: "d1", who: "Ramesh Yadav", what: "Licence", expiry: "2026-11-15", status: "soon", daysLeft: 5 },
  ],
  attentionCount: 3,
};

function open(page: "vehicles" | "drivers" | "routes", extra: Record<string, Handler> = {}, who: { role?: UserRole; permissions?: string[] } = {}) {
  signInAs(who.role ?? "school_admin", who.permissions);
  const calls = fakeApi({
    "GET /transport/summary": () => SUMMARY,
    "GET /transport/vehicles": () => ({ items: [BUS] }),
    "GET /transport/drivers": () => ({ items: [RAMESH, SUNITA, MOHAN] }),
    "GET /transport/routes": () => ({ items: [ROUTE] }),
    ...extra,
  });
  const element = page === "vehicles" ? <VehiclesPage /> : page === "drivers" ? <DriversPage /> : <RoutesPage />;
  const router = createMemoryRouter([{ path: "/transport/:page", element }], { initialEntries: [`/transport/${page}`] });
  render(
    <Provider store={store}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </Provider>
  );
  return { calls, user: userEvent.setup() };
}
const posted = (calls: Call[], method: string, path: string) => calls.filter((c) => c.method === method && c.path === path);
const refuse = (status: number, message: string, details: object[] = []) => () => new Response(JSON.stringify({ success: false, message, details }), { status, headers: { "Content-Type": "application/json" } });

afterEach(() => {
  cleanup();
  signOut();
  vi.unstubAllGlobals();
  for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
});

describe("how a paper is said", () => {
  it("in words: valid till, ends in, ended, not given; and a time of day as am or pm", () => {
    expect(paperWords({ status: "ok", expiry: "2027-06-30", daysLeft: 232 })).toBe("Valid till 30 Jun 2027");
    expect(paperWords({ status: "soon", expiry: "2026-11-20", daysLeft: 10 })).toBe("Ends in 10 days");
    expect(paperWords({ status: "soon", expiry: "2026-11-11", daysLeft: 1 })).toBe("Ends in 1 day");
    expect(paperWords({ status: "soon", expiry: "2026-11-10", daysLeft: 0 })).toBe("Ends today");
    expect(paperWords({ status: "expired", expiry: "2026-11-07", daysLeft: -3 })).toBe("Ended 3 days ago");
    expect(paperWords({ status: "missing", expiry: null, daysLeft: null })).toBe("Not given");
    expect([clock("07:10"), clock("12:00"), clock("00:05"), clock("14:30"), clock(null)]).toEqual(["7:10 AM", "12:00 PM", "12:05 AM", "2:30 PM", ""]);
  });
});

describe("Transport > Vehicles", () => {
  it("lists each vehicle with its plate, kind, seats, routes and how each paper stands, and says which papers to renew", async () => {
    open("vehicles");
    expect(await screen.findByRole("heading", { name: "Vehicles", level: 1 })).toBeInTheDocument();
    const table = await screen.findByRole("table", { name: "Vehicles" });
    expect(within(table).getByText("Bus 1")).toBeInTheDocument();
    expect(within(table).getByText("MP09 AB 1234")).toBeInTheDocument();
    expect(within(table).getByText("Tata Starbus")).toBeInTheDocument();
    expect(within(table).getByText("Arera Colony to School")).toBeInTheDocument();
    const papers = within(screen.getByRole("list", { name: "Papers of Bus 1" }));
    expect(papers.getByText("Valid till 30 Jun 2027")).toBeInTheDocument();
    expect(papers.getByText("Ends in 10 days")).toBeInTheDocument();
    expect(papers.getByText("Ended 3 days ago")).toBeInTheDocument();
    expect(papers.queryByText("Not given")).not.toBeInTheDocument(); // the permit is not asked, so a missing one is not shown
    // Only the vehicles' papers are said here (the driver's licence is on the Drivers page).
    const renew = await screen.findByLabelText("Papers to renew");
    expect(within(renew).getByText("2 papers to renew")).toBeInTheDocument();
    expect(within(renew).queryByText("Ramesh Yadav")).not.toBeInTheDocument();
  });

  it("asks the server once for the list and once for the numbers, and again for what the search says", async () => {
    const { calls, user } = open("vehicles");
    await screen.findByRole("table", { name: "Vehicles" });
    expect(calls.map((c) => `${c.method} ${c.path}`).sort()).toEqual(["GET /transport/summary", "GET /transport/vehicles"]);
    await user.type(screen.getByRole("searchbox", { name: /Search by number/ }), "starbus");
    await vi.waitFor(() => expect(calls.some((c) => c.path === "/transport/vehicles" && c.query.includes("search=starbus"))).toBe(true));
  });

  it("a vehicle with no permit date shows only the three papers the form asks (no Permit pill)", async () => {
    open("vehicles");
    const table = await screen.findByRole("table", { name: "Vehicles" });
    const papers = within(table).getByRole("list", { name: "Papers of Bus 1" });
    expect(within(papers).getAllByRole("listitem")).toHaveLength(3);
    expect(within(papers).queryByText(/Permit/)).not.toBeInTheDocument();
  });

  it("Add vehicle has exactly: number, registration number, kind, seats, driver, make and model, speed limit, insurance, fitness, pollution (no permit, no note)", async () => {
    const { user } = open("vehicles");
    await screen.findByRole("table", { name: "Vehicles" });
    await user.click(screen.getByRole("button", { name: "Add vehicle" }));
    const dialog = await screen.findByRole("dialog", { name: "Add vehicle" });
    for (const label of [/^Vehicle number/, /^Registration number/, /^Kind of vehicle/, /^Seats/, /^Driver/, /^Make and model/, /^Speed limit/, /^Insurance/, /^Fitness certificate/, /^Pollution certificate/]) expect(within(dialog).getByLabelText(label)).toBeInTheDocument();
    expect(within(dialog).queryByLabelText(/^Permit/)).not.toBeInTheDocument();
    expect(within(dialog).queryByLabelText(/^Note/)).not.toBeInTheDocument();
  });

  it("Add vehicle: the boxes that must be filled say so and nothing is sent; filled, one request, and a note says it is added", async () => {
    const { calls, user } = open("vehicles", { "POST /transport/vehicles": () => ({ ...BUS, id: "v2", number: "Bus 2" }) });
    await screen.findByRole("table", { name: "Vehicles" });
    await user.click(screen.getByRole("button", { name: "Add vehicle" }));
    const dialog = await screen.findByRole("dialog", { name: "Add vehicle" });
    await user.click(within(dialog).getByRole("button", { name: "Add vehicle" }));
    expect(await within(dialog).findByText("Enter the vehicle number (like Bus 1)")).toBeInTheDocument();
    expect(within(dialog).getByText("Enter the registration number")).toBeInTheDocument();
    expect(within(dialog).getByText("Enter the seats")).toBeInTheDocument();
    expect(posted(calls, "POST", "/transport/vehicles")).toHaveLength(0);

    await user.type(within(dialog).getByLabelText(/^Vehicle number/), "Bus 2");
    await user.type(within(dialog).getByLabelText(/^Registration number/), "mp09 cd 5678");
    await user.type(within(dialog).getByLabelText(/^Seats/), "30");
    await user.type(within(dialog).getByLabelText(/^Insurance/), "2027-03-31");
    await user.click(within(dialog).getByRole("button", { name: "Add vehicle" }));
    expect(await screen.findByText("Vehicle added")).toBeInTheDocument();
    const sent = posted(calls, "POST", "/transport/vehicles");
    expect(sent).toHaveLength(1);
    expect(sent[0].body).toMatchObject({ number: "Bus 2", registrationNumber: "MP09 CD 5678", seats: 30, type: "bus", insuranceExpiry: "2027-03-31", fitnessExpiry: "" });
  });

  it("the list says each vehicle's driver, or that it has none yet", async () => {
    open("vehicles", { "GET /transport/vehicles": () => ({ items: [BUS, { ...BUS, id: "v2", number: "Bus 2", registrationNumber: "MP09 CD 5678", driverId: null, driver: null }] }) });
    const table = await screen.findByRole("table", { name: "Vehicles" });
    const rows = within(table).getAllByRole("row");
    expect(within(rows[1]).getByText("Ramesh Yadav")).toBeInTheDocument();
    expect(within(rows[1]).getByText("9876543210")).toBeInTheDocument();
    expect(within(rows[2]).getByText("No driver yet")).toBeInTheDocument();
  });

  it("Add vehicle: Driver offers the working drivers who are on no vehicle (not an attendant, not Ramesh who has Bus 1); the one chosen goes with the vehicle", async () => {
    const { calls, user } = open("vehicles", { "POST /transport/vehicles": (body) => ({ ...BUS, ...(body as object), id: "v2" }) });
    await screen.findByRole("table", { name: "Vehicles" });
    await user.click(screen.getByRole("button", { name: "Add vehicle" }));
    const dialog = await screen.findByRole("dialog", { name: "Add vehicle" });
    await user.type(within(dialog).getByLabelText(/^Vehicle number/), "Bus 2");
    await user.type(within(dialog).getByLabelText(/^Registration number/), "MP09 CD 5678");
    await user.type(within(dialog).getByLabelText(/^Seats/), "30");
    await user.click(within(dialog).getByRole("button", { name: /Driver/ }));
    const options = (await screen.findAllByRole("option")).map((o) => o.textContent);
    expect(options).toEqual(["No driver yet", "Mohan Lal · 9811122233"]);
    await user.click(screen.getByRole("option", { name: "Mohan Lal · 9811122233" }));
    await user.click(within(dialog).getByRole("button", { name: "Add vehicle" }));
    await screen.findByText("Vehicle added");
    expect(posted(calls, "POST", "/transport/vehicles")[0].body).toMatchObject({ number: "Bus 2", driverId: "d3" });
  });

  it("Add vehicle with no driver chosen sends none", async () => {
    const { calls, user } = open("vehicles", { "POST /transport/vehicles": (body) => ({ ...BUS, ...(body as object), id: "v2" }) });
    await screen.findByRole("table", { name: "Vehicles" });
    await user.click(screen.getByRole("button", { name: "Add vehicle" }));
    const dialog = await screen.findByRole("dialog", { name: "Add vehicle" });
    await user.type(within(dialog).getByLabelText(/^Vehicle number/), "Bus 2");
    await user.type(within(dialog).getByLabelText(/^Registration number/), "MP09 CD 5678");
    await user.type(within(dialog).getByLabelText(/^Seats/), "30");
    await user.click(within(dialog).getByRole("button", { name: "Add vehicle" }));
    await screen.findByText("Vehicle added");
    expect(posted(calls, "POST", "/transport/vehicles")[0].body).toMatchObject({ driverId: "" });
  });

  it("Change vehicle: its own driver is shown and still offered, with the free ones; a driver the server says is on another vehicle is said under the box", async () => {
    const { user } = open("vehicles", { "PATCH /transport/vehicles/v1": refuse(409, "Mohan Lal is already the driver of Bus 2.", [{ path: "driverId", message: "Mohan Lal is already the driver of Bus 2" }]) });
    await screen.findByRole("table", { name: "Vehicles" });
    await user.click(screen.getByRole("button", { name: "Change Bus 1" }));
    const dialog = await screen.findByRole("dialog", { name: "Change Bus 1" });
    const trigger = within(dialog).getByRole("button", { name: /Driver/ });
    expect(trigger).toHaveTextContent("Ramesh Yadav");
    await user.click(trigger);
    expect((await screen.findAllByRole("option")).map((o) => o.textContent)).toEqual(["No driver yet", "Mohan Lal · 9811122233", "Ramesh Yadav · 9876543210"]);
    await user.click(screen.getByRole("option", { name: "Mohan Lal · 9811122233" }));
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    expect((await within(dialog).findAllByText("Mohan Lal is already the driver of Bus 2")).length).toBeGreaterThan(0);
  });

  it("a plate that is already in the list is said under its box, and the dialog stays open", async () => {
    const { user } = open("vehicles", { "POST /transport/vehicles": refuse(409, "A vehicle with this registration number is already in the list.", [{ path: "registrationNumber", message: "Another vehicle has this registration number" }]) });
    await screen.findByRole("table", { name: "Vehicles" });
    await user.click(screen.getByRole("button", { name: "Add vehicle" }));
    const dialog = await screen.findByRole("dialog", { name: "Add vehicle" });
    await user.type(within(dialog).getByLabelText(/^Vehicle number/), "Bus 2");
    await user.type(within(dialog).getByLabelText(/^Registration number/), "MP09 AB 1234");
    await user.type(within(dialog).getByLabelText(/^Seats/), "30");
    await user.click(within(dialog).getByRole("button", { name: "Add vehicle" }));
    expect(await within(dialog).findAllByText("Another vehicle has this registration number")).not.toHaveLength(0);
    expect(screen.getByRole("dialog", { name: "Add vehicle" })).toBeInTheDocument();
  });

  it("changing a vehicle opens it filled in; switching it off sends only that with the rest as it was", async () => {
    const { calls, user } = open("vehicles", { "PATCH /transport/vehicles/v1": (body) => ({ ...BUS, ...(body as object) }) });
    await screen.findByRole("table", { name: "Vehicles" });
    await user.click(screen.getByRole("button", { name: "Change Bus 1" }));
    const dialog = await screen.findByRole("dialog", { name: "Change Bus 1" });
    expect(within(dialog).getByLabelText(/^Registration number/)).toHaveValue("MP09 AB 1234");
    expect(within(dialog).getByLabelText(/^Seats/)).toHaveValue(40);
    expect(within(dialog).getByLabelText(/^Fitness certificate/)).toHaveValue("2026-11-20");
    await user.click(within(dialog).getByRole("switch"));
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await screen.findByText("Vehicle saved");
    expect(posted(calls, "PATCH", "/transport/vehicles/v1")[0].body).toMatchObject({ isActive: false, number: "Bus 1", seats: 40 });
  });

  it("the driver link: made once and shown as a page address with the link after the #; a new one replaces it; switching it off asks the server and closes", async () => {
    const KEY = `${"b".repeat(24)}.${"y".repeat(32)}`;
    const { calls, user } = open("vehicles", { "POST /transport/vehicles/v1/tracking-key": () => ({ key: KEY }), "DELETE /transport/vehicles/v1/tracking-key": () => null });
    await screen.findByRole("table", { name: "Vehicles" });
    await user.click(screen.getByRole("button", { name: "Driver link for Bus 1" }));
    const dialog = await screen.findByRole("dialog", { name: "Driver link for Bus 1" });
    expect(within(dialog).getByText("This vehicle has no link yet.")).toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: "Switch off" })).not.toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "Make the link" }));
    expect(posted(calls, "POST", "/transport/vehicles/v1/tracking-key")).toHaveLength(1);
    expect(await within(dialog).findByLabelText("Driver link")).toHaveValue(`${window.location.origin}/driver-track#${KEY}`);
  });

  it("a vehicle that already has a link says it cannot be shown again, and can be switched off", async () => {
    const { calls, user } = open("vehicles", { "GET /transport/vehicles": () => ({ items: [{ ...BUS, trackingOn: true }] }), "DELETE /transport/vehicles/v1/tracking-key": () => null });
    await screen.findByRole("table", { name: "Vehicles" });
    await user.click(screen.getByRole("button", { name: "Driver link for Bus 1" }));
    const dialog = await screen.findByRole("dialog", { name: "Driver link for Bus 1" });
    expect(within(dialog).getByText(/cannot be shown again/i)).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Switch off" }));
    await user.click(await screen.findByRole("button", { name: /^Yes/ }));
    await screen.findByText("Driver link switched off");
    expect(posted(calls, "DELETE", "/transport/vehicles/v1/tracking-key")).toHaveLength(1);
  });

  it("a person who may only see transport has no driver link button", async () => {
    open("vehicles", {}, { role: "receptionist", permissions: ["transport.view"] });
    await screen.findByRole("table", { name: "Vehicles" });
    expect(screen.queryByRole("button", { name: /^Driver link for/ })).not.toBeInTheDocument();
  });

  it("a person who may only see transport reads the list: no Add vehicle and no Change buttons", async () => {
    open("vehicles", {}, { role: "receptionist", permissions: ["transport.view"] });
    await screen.findByRole("table", { name: "Vehicles" });
    expect(screen.queryByRole("button", { name: "Add vehicle" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Change / })).not.toBeInTheDocument();
  });

  it("an empty school is told so, with the button to add the first vehicle", async () => {
    open("vehicles", { "GET /transport/vehicles": () => ({ items: [] }) });
    expect(await screen.findByText("No vehicles yet")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Add vehicle" })).toHaveLength(2);
  });
});

describe("Transport > Drivers", () => {
  it("lists drivers and attendants with mobile, emergency number, licence and how long it is valid, and the routes they run", async () => {
    open("drivers");
    const table = await screen.findByRole("table", { name: "Drivers and attendants" });
    const rows = within(table).getAllByRole("row");
    expect(within(rows[1]).getByText("Ramesh Yadav")).toBeInTheDocument();
    expect(within(rows[1]).getByText("9876543210")).toBeInTheDocument();
    expect(within(rows[1]).getByText("ramesh@example.com")).toBeInTheDocument();
    expect(within(rows[1]).getByText("Alternate 9876500000")).toBeInTheDocument();
    expect(within(rows[1]).getByText("MP0920110012345")).toBeInTheDocument();
    expect(within(rows[1]).getByText("Ends in 5 days")).toBeInTheDocument();
    expect(within(rows[1]).getByText("Arera Colony to School")).toBeInTheDocument();
    expect(within(rows[2]).getByText("Sunita Bai")).toBeInTheDocument();
    expect(within(rows[2]).getByText("None yet")).toBeInTheDocument();
    // The licence to renew is said here (not the vehicle's papers).
    const renew = await screen.findByLabelText("Papers to renew");
    expect(within(renew).getByText("1 paper to renew")).toBeInTheDocument();
    expect(within(renew).queryByText(/Bus 1/)).not.toBeInTheDocument();
  });

  it("gives a driver with no staff record an app login by their email: a staff member of the post Driver", async () => {
    const { calls, user } = open("drivers", { "POST /staff/members": () => ({}), "GET /transport/drivers": () => ({ items: [{ ...RAMESH, email: null }, SUNITA] }) });
    await user.click(await screen.findByRole("button", { name: "Give app login to Ramesh Yadav" }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Send invitation" }));
    expect(within(dialog).getByText("Enter the email: the login invitation is sent to it")).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText(/^Email/), "ramesh@example.com");
    await user.click(within(dialog).getByRole("button", { name: "Send invitation" }));
    await waitFor(() => expect(posted(calls, "POST", "/staff/members")).toHaveLength(1));
    expect(posted(calls, "POST", "/staff/members")[0].body).toEqual({ name: "Ramesh Yadav", role: "driver", mobile: "9876543210", email: "ramesh@example.com", giveLogin: true });
  });

  it("a driver's app login starts with the email the school already has for them", async () => {
    const { user } = open("drivers", { "POST /staff/members": () => ({}) });
    await user.click(await screen.findByRole("button", { name: "Give app login to Ramesh Yadav" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByLabelText(/^Email/)).toHaveValue("ramesh@example.com");
  });

  it("the chips ask for drivers or attendants only", async () => {
    const { calls, user } = open("drivers");
    await screen.findByRole("table", { name: "Drivers and attendants" });
    await user.click(screen.getByRole("radio", { name: "Attendants" }));
    await vi.waitFor(() => expect(calls.some((c) => c.path === "/transport/drivers" && c.query.includes("role=attendant"))).toBe(true));
  });

  it("Add driver asks exactly: name, mobile, email, alternate number, driving licence, licence valid till, joined on, address", async () => {
    const { calls, user } = open("drivers", { "POST /transport/drivers": (body) => ({ ...RAMESH, ...(body as object), id: "d9" }) });
    await screen.findByRole("table", { name: "Drivers and attendants" });
    await user.click(screen.getByRole("button", { name: "Add driver" }));
    const dialog = await screen.findByRole("dialog", { name: "Add driver" });
    const labels = within(dialog)
      .getAllByRole("textbox")
      .concat(Array.from(dialog.querySelectorAll<HTMLInputElement>("input[type=date]")))
      .map((el) => el.id)
      .sort();
    expect(labels).toEqual(["crew-address", "crew-emergencyMobile", "crew-email", "crew-joiningDate", "crew-licenseExpiry", "crew-licenseNumber", "crew-mobile", "crew-name"].sort());
    expect(within(dialog).queryByLabelText(/^Works as/)).not.toBeInTheDocument();
    expect(within(dialog).queryByLabelText(/^Note/)).not.toBeInTheDocument();
    for (const label of [/^Name/, /^Mobile number/, /^Email/, /^Alternate number/, /^Driving licence/, /^Licence valid till/, /^Joined on/, /^Address/]) expect(within(dialog).getByLabelText(label)).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Add" }));
    expect(await within(dialog).findByText("Enter the name")).toBeInTheDocument();
    expect(within(dialog).getByText("Enter the 10-digit mobile number")).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText(/^Email/), "not-an-email");
    await user.click(within(dialog).getByRole("button", { name: "Add" }));
    expect(await within(dialog).findByText("Enter a valid email address")).toBeInTheDocument();
    expect(posted(calls, "POST", "/transport/drivers")).toHaveLength(0);
    await user.clear(within(dialog).getByLabelText(/^Email/));
    await user.type(within(dialog).getByLabelText(/^Name/), "Mohan Lal");
    await user.type(within(dialog).getByLabelText(/^Mobile number/), "98 76 54 32 10");
    // Only the digits are kept, at most 10.
    expect(within(dialog).getByLabelText(/^Mobile number/)).toHaveValue("9876543210");
    await user.type(within(dialog).getByLabelText(/^Email/), "Mohan@Example.com");
    await user.type(within(dialog).getByLabelText(/^Alternate number/), "9811122233");
    await user.type(within(dialog).getByLabelText(/^Driving licence number/), "mp09 2011 0099");
    await user.type(within(dialog).getByLabelText(/^Licence valid till/), "2028-01-31");
    await user.type(within(dialog).getByLabelText(/^Joined on/), "2026-12-01");
    await user.type(within(dialog).getByLabelText(/^Address/), "12 Arera Colony, Bhopal");
    await user.click(within(dialog).getByRole("button", { name: "Add" }));
    await screen.findByText("Driver added");
    expect(posted(calls, "POST", "/transport/drivers")[0].body).toMatchObject({
      name: "Mohan Lal",
      role: "driver",
      mobile: "9876543210",
      email: "mohan@example.com",
      emergencyMobile: "9811122233",
      licenseNumber: "MP09 2011 0099",
      licenseExpiry: "2028-01-31",
      joiningDate: "2026-12-01",
      address: "12 Arera Colony, Bhopal",
    });
    cleanup();

    const second = open("drivers", { "POST /transport/drivers": (body) => ({ ...SUNITA, ...(body as object), id: "d10" }) });
    await screen.findByRole("table", { name: "Drivers and attendants" });
    await second.user.click(screen.getByRole("button", { name: "Add attendant" }));
    const attendant = await screen.findByRole("dialog", { name: "Add attendant" });
    expect(within(attendant).queryByLabelText("Driving licence number")).not.toBeInTheDocument();
    expect(within(attendant).getByLabelText(/^Email/)).toBeInTheDocument();
    await second.user.type(within(attendant).getByLabelText(/^Name/), "Geeta Devi");
    await second.user.type(within(attendant).getByLabelText(/^Mobile number/), "9811122233");
    await second.user.click(within(attendant).getByRole("button", { name: "Add" }));
    await screen.findByText("Attendant added");
    expect(posted(second.calls, "POST", "/transport/drivers")[0].body).toMatchObject({ role: "attendant", licenseNumber: "", licenseExpiry: "" });
  });

  it("Add driver: ticking Give login access makes the email needed; the one request carries giveLogin and the toast says where the invitation went", async () => {
    const { calls, user } = open("drivers", { "POST /transport/drivers": (body) => ({ ...RAMESH, ...(body as object), id: "d11", invite: { email: "mohan@example.com", inviteExpiresAt: "2026-12-20T00:00:00Z", emailSent: true } }) });
    await screen.findByRole("table", { name: "Drivers and attendants" });
    await user.click(screen.getByRole("button", { name: "Add driver" }));
    const dialog = await screen.findByRole("dialog", { name: "Add driver" });
    const box = within(dialog).getByRole("checkbox", { name: "Give login access" });
    expect(box).not.toBeChecked();
    expect(within(dialog).getByText("Email").closest("label")).toHaveTextContent(/optional/i);
    await user.click(box);
    expect(within(dialog).getByText("Email").closest("label")).not.toHaveTextContent(/optional/i);
    await user.type(within(dialog).getByLabelText(/^Name/), "Mohan Lal");
    await user.type(within(dialog).getByLabelText(/^Mobile number/), "9876543210");
    await user.click(within(dialog).getByRole("button", { name: "Add" }));
    expect(await within(dialog).findByText("Enter the email: the login invitation is sent to it")).toBeInTheDocument();
    expect(posted(calls, "POST", "/transport/drivers")).toHaveLength(0);
    await user.type(within(dialog).getByLabelText(/^Email/), "mohan@example.com");
    await user.click(within(dialog).getByRole("button", { name: "Add" }));
    expect(await screen.findByText("Driver added. Invitation sent to mohan@example.com")).toBeInTheDocument();
    expect(posted(calls, "POST", "/transport/drivers")).toHaveLength(1);
    expect(posted(calls, "POST", "/transport/drivers")[0].body).toMatchObject({ name: "Mohan Lal", email: "mohan@example.com", giveLogin: true });
  });

  it("the login box is only for a driver being added, and only for someone who may add staff; unticked, no giveLogin goes", async () => {
    const first = open("drivers", { "POST /transport/drivers": (body) => ({ ...RAMESH, ...(body as object), id: "d12" }) });
    await screen.findByRole("table", { name: "Drivers and attendants" });
    await first.user.click(screen.getByRole("button", { name: "Add attendant" }));
    const attendant = await screen.findByRole("dialog", { name: "Add attendant" });
    expect(within(attendant).queryByRole("checkbox", { name: "Give login access" })).not.toBeInTheDocument();
    cleanup();

    const second = open("drivers", {}, { role: "staff", permissions: ["transport.view", "transport.manage"] });
    await screen.findByRole("table", { name: "Drivers and attendants" });
    await second.user.click(screen.getByRole("button", { name: "Add driver" }));
    expect(within(await screen.findByRole("dialog", { name: "Add driver" })).queryByRole("checkbox", { name: "Give login access" })).not.toBeInTheDocument();
    cleanup();

    const third = open("drivers", { "POST /transport/drivers": (body) => ({ ...RAMESH, ...(body as object), id: "d13" }) });
    await screen.findByRole("table", { name: "Drivers and attendants" });
    await third.user.click(screen.getByRole("button", { name: "Change Ramesh Yadav" }));
    expect(within(await screen.findByRole("dialog", { name: "Change Ramesh Yadav" })).queryByRole("checkbox", { name: "Give login access" })).not.toBeInTheDocument();
  });

  it("the mobile and the alternate number must be 10 digits starting with 6, 7, 8 or 9: said under the box, nothing sent", async () => {
    const { calls, user } = open("drivers");
    await screen.findByRole("table", { name: "Drivers and attendants" });
    await user.click(screen.getByRole("button", { name: "Add driver" }));
    const dialog = await screen.findByRole("dialog", { name: "Add driver" });
    await user.type(within(dialog).getByLabelText(/^Name/), "Mohan Lal");
    await user.type(within(dialog).getByLabelText(/^Mobile number/), "5876543210");
    await user.type(within(dialog).getByLabelText(/^Alternate number/), "98765");
    await user.click(within(dialog).getByRole("button", { name: "Add" }));
    expect(await within(dialog).findByText("The mobile number is 10 digits, starting with 6, 7, 8 or 9")).toBeInTheDocument();
    expect(within(dialog).getByText("The alternate number is 10 digits, starting with 6, 7, 8 or 9")).toBeInTheDocument();
    expect(posted(calls, "POST", "/transport/drivers")).toHaveLength(0);
    // Letters are not let in, and a 11th digit is not taken.
    await user.clear(within(dialog).getByLabelText(/^Mobile number/));
    await user.type(within(dialog).getByLabelText(/^Mobile number/), "98ab765432109");
    expect(within(dialog).getByLabelText(/^Mobile number/)).toHaveValue("9876543210");
  });

  it("each driver is one row: name and post, mobile / email / alternate, licence, routes, app login, status", async () => {
    open("drivers");
    const table = await screen.findByRole("table", { name: "Drivers and attendants" });
    const rows = within(table).getAllByRole("row");
    const cells = within(rows[1]).getAllByRole("cell");
    expect(cells).toHaveLength(8);
    expect(within(cells[0]).getByText("Ramesh Yadav")).toBeInTheDocument();
    expect(cells[0]).toHaveTextContent("Driver");
    expect(cells[0]).toHaveTextContent("joined 1 Apr 2024");
    expect(cells[1]).toHaveTextContent("9876543210");
    expect(cells[1]).toHaveTextContent("ramesh@example.com");
    expect(cells[2]).toHaveTextContent("MP0920110012345");
    expect(cells[3]).toHaveTextContent("Bus 1");
    expect(cells[4]).toHaveTextContent("Arera Colony to School");
    expect(within(cells[5]).getByRole("button", { name: "Give app login to Ramesh Yadav" })).toBeInTheDocument();
    expect(cells[6]).toHaveTextContent("Working");
    // An attendant has no licence and no app login: a dash, not a blank.
    const attendant = within(rows[2]).getAllByRole("cell");
    expect(attendant[2]).toHaveTextContent("-");
    expect(attendant[3]).toHaveTextContent("-");
    expect(attendant[5]).toHaveTextContent("-");
    // A driver on no vehicle yet says so.
    expect(within(within(table).getAllByRole("row")[3]).getAllByRole("cell")[3]).toHaveTextContent("None yet");
  });

  it("Change driver: no Working switch; the email, once given, is locked and is not called optional; with none it can be typed", async () => {
    const { calls, user } = open("drivers", { "PATCH /transport/drivers/d1": (body) => ({ ...RAMESH, ...(body as object) }) });
    await screen.findByRole("table", { name: "Drivers and attendants" });
    await user.click(screen.getByRole("button", { name: "Change Ramesh Yadav" }));
    const dialog = await screen.findByRole("dialog", { name: "Change Ramesh Yadav" });
    expect(within(dialog).queryByText(/Working with the school/)).not.toBeInTheDocument();
    expect(within(dialog).queryByRole("switch")).not.toBeInTheDocument();
    expect(within(dialog).getByLabelText(/^Email/)).toBeDisabled();
    expect(within(dialog).getByLabelText(/^Email/)).toHaveValue("ramesh@example.com");
    expect(within(dialog).getByText("Email").closest("label")).not.toHaveTextContent(/optional/i);
    await user.type(within(dialog).getByLabelText(/^Address/), "Arera Colony");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(posted(calls, "PATCH", "/transport/drivers/d1")).toHaveLength(1));
    const body = posted(calls, "PATCH", "/transport/drivers/d1")[0].body as Record<string, unknown>;
    expect(body).toMatchObject({ email: "ramesh@example.com", address: "Arera Colony" });
    expect(body).not.toHaveProperty("isActive");
    cleanup();

    const none = open("drivers", { "GET /transport/drivers": () => ({ items: [{ ...RAMESH, email: null }, SUNITA] }) });
    await screen.findByRole("table", { name: "Drivers and attendants" });
    await none.user.click(screen.getByRole("button", { name: "Change Ramesh Yadav" }));
    const open2 = await screen.findByRole("dialog", { name: "Change Ramesh Yadav" });
    expect(within(open2).getByLabelText(/^Email/)).toBeEnabled();
    expect(within(open2).getByText("Email").closest("label")).toHaveTextContent(/optional/i);
    cleanup();

    // A driver whose app login was made before has that login's email: it is shown, locked, and not optional.
    const withLogin = open("drivers", { "GET /transport/drivers": () => ({ items: [{ ...RAMESH, email: null, appLogin: { state: "invited", staffId: "s1", email: "login@example.com" } }, SUNITA] }) });
    await screen.findByRole("table", { name: "Drivers and attendants" });
    await withLogin.user.click(screen.getByRole("button", { name: "Change Ramesh Yadav" }));
    const open3 = await screen.findByRole("dialog", { name: "Change Ramesh Yadav" });
    expect(within(open3).getByLabelText(/^Email/)).toHaveValue("login@example.com");
    expect(within(open3).getByLabelText(/^Email/)).toBeDisabled();
  });

  it("Make inactive says which vehicle they will be taken off", async () => {
    const { user } = open("drivers");
    await screen.findByRole("table", { name: "Drivers and attendants" });
    await user.click(screen.getByRole("button", { name: "Make Ramesh Yadav inactive" }));
    const ask = await screen.findByRole("dialog", { name: "Make Ramesh Yadav inactive?" });
    expect(within(ask).getByText(/taken off Bus 1/)).toBeInTheDocument();
    cleanup();
    const plain = open("drivers");
    await screen.findByRole("table", { name: "Drivers and attendants" });
    await plain.user.click(screen.getByRole("button", { name: "Make Mohan Lal inactive" }));
    expect(within(await screen.findByRole("dialog", { name: "Make Mohan Lal inactive?" })).queryByText(/taken off/)).not.toBeInTheDocument();
  });

  it("Make inactive asks first, then only isActive goes", async () => {
    const { calls, user } = open("drivers", { "PATCH /transport/drivers/d1": (body) => ({ ...RAMESH, ...(body as object) }) });
    await screen.findByRole("table", { name: "Drivers and attendants" });
    await user.click(screen.getByRole("button", { name: "Make Ramesh Yadav inactive" }));
    const ask = await screen.findByRole("dialog", { name: "Make Ramesh Yadav inactive?" });
    expect(within(ask).getByText(/Arera Colony to School/)).toBeInTheDocument();
    expect(posted(calls, "PATCH", "/transport/drivers/d1")).toHaveLength(0);
    await user.click(within(ask).getByRole("button", { name: "Cancel" }));
    expect(posted(calls, "PATCH", "/transport/drivers/d1")).toHaveLength(0);
    await user.click(screen.getByRole("button", { name: "Make Ramesh Yadav inactive" }));
    await user.click(within(await screen.findByRole("dialog", { name: "Make Ramesh Yadav inactive?" })).getByRole("button", { name: "Make inactive" }));
    await waitFor(() => expect(posted(calls, "PATCH", "/transport/drivers/d1")).toHaveLength(1));
    expect(posted(calls, "PATCH", "/transport/drivers/d1")[0].body).toEqual({ isActive: false });
    expect(await screen.findByText("Ramesh Yadav is inactive")).toBeInTheDocument();
  });

  it("an inactive driver shows Inactive with Make active, which needs no question", async () => {
    const back = open("drivers", { "GET /transport/drivers": () => ({ items: [{ ...RAMESH, isActive: false }, SUNITA] }), "PATCH /transport/drivers/d1": (body) => ({ ...RAMESH, ...(body as object) }) });
    await screen.findByRole("table", { name: "Drivers and attendants" });
    const row = within(screen.getByRole("table", { name: "Drivers and attendants" })).getAllByRole("row")[1];
    expect(within(row).getByText("Inactive")).toBeInTheDocument();
    await back.user.click(within(row).getByRole("button", { name: "Make Ramesh Yadav active" }));
    await waitFor(() => expect(posted(back.calls, "PATCH", "/transport/drivers/d1")).toHaveLength(1));
    expect(posted(back.calls, "PATCH", "/transport/drivers/d1")[0].body).toEqual({ isActive: true });
  });

  it("a mobile number that someone already has is said under its box", async () => {
    const { user } = open("drivers", { "POST /transport/drivers": refuse(409, "Ramesh Yadav already has this mobile number.", [{ path: "mobile", message: "Ramesh Yadav already has this mobile number" }]) });
    await screen.findByRole("table", { name: "Drivers and attendants" });
    await user.click(screen.getByRole("button", { name: "Add driver" }));
    const dialog = await screen.findByRole("dialog", { name: "Add driver" });
    await user.type(within(dialog).getByLabelText(/^Name/), "Mohan Lal");
    await user.type(within(dialog).getByLabelText(/^Mobile number/), "9876543210");
    await user.click(within(dialog).getByRole("button", { name: "Add" }));
    expect((await within(dialog).findAllByText("Ramesh Yadav already has this mobile number")).length).toBeGreaterThan(0);
  });

  it("a person who may only see transport has no Add or Change buttons", async () => {
    open("drivers", {}, { role: "receptionist", permissions: ["transport.view"] });
    await screen.findByRole("table", { name: "Drivers and attendants" });
    expect(screen.queryByRole("button", { name: /^Add / })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Change / })).not.toBeInTheDocument();
  });
});

describe("Transport > Routes", () => {
  it("shows each route as a card: its vehicle, driver and attendant, when it leaves, and its stops in order with times and fee", async () => {
    open("routes");
    const card = await screen.findByRole("group", { name: "Arera Colony to School" });
    expect(within(card).getByText("Leaves school 2:30 PM")).toBeInTheDocument();
    expect(within(card).getByText("Bus 1 · MP09 AB 1234")).toBeInTheDocument();
    expect(within(card).getByText("Ramesh Yadav · 9876543210")).toBeInTheDocument();
    expect(within(card).queryByText("Attendant")).not.toBeInTheDocument(); // none on this route: no empty box
    const stops = within(within(card).getByRole("list", { name: "Stops of Arera Colony to School" })).getAllByRole("listitem");
    expect(stops.map((s) => s.textContent)).toEqual(["1Arera Colony7:10 AM · drop 2:40 PM", "2Shahpura7:25 AM"]);
  });

  it("Add route: From and To are needed; with them, a stop typed and an empty one left out, one request carries the stops in order", async () => {
    const { calls, user } = open("routes", { "POST /transport/routes": (body) => ({ ...ROUTE, ...(body as object), id: "r2" }) });
    await screen.findByRole("group", { name: "Arera Colony to School" });
    await user.click(screen.getByRole("button", { name: "Add route" }));
    const dialog = await screen.findByRole("dialog", { name: "Add route" });
    await user.click(within(dialog).getByRole("button", { name: "Add route" }));
    expect(await within(dialog).findByText("Enter the place the route starts from")).toBeInTheDocument();
    expect(within(dialog).getByText("Enter the place the route goes to")).toBeInTheDocument();
    expect(within(dialog).getByText("Choose the vehicle")).toBeInTheDocument(); // the vehicle is needed
    expect(posted(calls, "POST", "/transport/routes")).toHaveLength(0);

    await user.type(within(dialog).getByLabelText(/^From/), "Kolar");
    await user.type(within(dialog).getByLabelText(/^To/), "School");
    await user.click(within(dialog).getByRole("button", { name: /Vehicle/ }));
    await user.click(await screen.findByRole("option", { name: /Bus 1/ }));
    // Bus 1 has its driver: shown, not asked.
    expect(within(dialog).getByLabelText(/^Driver/)).toHaveValue("Ramesh Yadav · 9876543210");
    expect(within(dialog).getByLabelText(/^Driver/)).toBeDisabled();
    await user.type(within(dialog).getByLabelText("Stop 1 name"), "Kolar Road");
    // A stop asks its name, the approximate pick-up time and the (optional) drop time: no fee; and the route asks for no attendant.
    expect(within(dialog).getByLabelText("Stop 1 pick-up time")).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Stop 1 drop time")).toBeInTheDocument();
    expect(within(dialog).queryByLabelText(/fee/i)).not.toBeInTheDocument();
    expect(within(dialog).queryByLabelText(/^Attendant/)).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Add stop" }));
    await user.click(within(dialog).getByRole("button", { name: "Add stop" }));
    await user.type(within(dialog).getByLabelText("Stop 2 name"), "Bhel Square");
    // The empty third stop is left out; stop 2 moves above stop 1.
    await user.click(within(dialog).getByRole("button", { name: "Move stop 2 up" }));
    await user.click(within(dialog).getByRole("button", { name: "Add route" }));
    await screen.findByText("Route added");
    const sent = posted(calls, "POST", "/transport/routes")[0].body as { name: string; vehicleId: string; driverId: string | null; stops: { name: string; fee: string }[]; morningStart: string };
    expect(sent).toMatchObject({ from: "Kolar", to: "School", vehicleId: "v1", driverId: null });
    expect(sent.stops.map((s) => s.name)).toEqual(["Bhel Square", "Kolar Road"]);
  });

  it("a vehicle with no driver: the driver is chosen in the route (drivers on no vehicle), needed, and sent with the route", async () => {
    const NO_DRIVER: Vehicle = { ...BUS, id: "v2", number: "Bus 2", registrationNumber: "MP09 AB 2222", driverId: null, driver: null, routes: [] };
    const { calls, user } = open("routes", {
      "GET /transport/vehicles": () => ({ items: [BUS, NO_DRIVER] }),
      "POST /transport/routes": (body) => ({ ...ROUTE, ...(body as object), id: "r2" }),
    });
    await screen.findByRole("group", { name: "Arera Colony to School" });
    await user.click(screen.getByRole("button", { name: "Add route" }));
    const dialog = await screen.findByRole("dialog", { name: "Add route" });
    await user.type(within(dialog).getByLabelText(/^From/), "Kolar");
    await user.type(within(dialog).getByLabelText(/^To/), "School");
    await user.click(within(dialog).getByRole("button", { name: /Vehicle/ }));
    await user.click(await screen.findByRole("option", { name: /Bus 2/ }));
    await user.click(within(dialog).getByRole("button", { name: "Add route" }));
    expect(await within(dialog).findByText("Choose the driver")).toBeInTheDocument();
    expect(posted(calls, "POST", "/transport/routes")).toHaveLength(0);
    await user.click(within(dialog).getByRole("button", { name: /Driver/ }));
    expect(screen.queryByRole("option", { name: /Ramesh Yadav/ })).not.toBeInTheDocument(); // Ramesh is on Bus 1
    await user.click(await screen.findByRole("option", { name: /Mohan Lal/ }));
    await user.click(within(dialog).getByRole("button", { name: "Add route" }));
    await screen.findByText("Route added");
    expect(posted(calls, "POST", "/transport/routes")[0].body).toMatchObject({ vehicleId: "v2", driverId: "d3" });
  });

  it("a vehicle with no driver and no free driver: the driver list offers Add driver, the new driver is made right there and chosen for the route", async () => {
    const NO_DRIVER: Vehicle = { ...BUS, id: "v2", number: "Bus 2", registrationNumber: "MP09 AB 2222", driverId: null, driver: null, routes: [] };
    const NEW_DRIVER: CrewMember = { ...MOHAN, id: "d9", name: "Kamal Singh", mobile: "9822233344" };
    const { calls, user } = open("routes", {
      "GET /transport/vehicles": () => ({ items: [NO_DRIVER] }),
      "GET /transport/drivers": () => ({ items: [] }), // not one driver in the school yet
      "POST /transport/drivers": () => NEW_DRIVER,
      "POST /transport/routes": (body) => ({ ...ROUTE, ...(body as object), id: "r2" }),
    });
    await screen.findByRole("group", { name: "Arera Colony to School" });
    await user.click(screen.getByRole("button", { name: "Add route" }));
    const route = await screen.findByRole("dialog", { name: "Add route" });
    await user.type(within(route).getByLabelText(/^From/), "Kolar");
    await user.type(within(route).getByLabelText(/^To/), "School");
    await user.click(within(route).getByRole("button", { name: /Vehicle/ }));
    await user.click(await screen.findByRole("option", { name: /Bus 2/ }));
    await user.click(within(route).getByRole("button", { name: /Driver/ }));
    await user.click(await screen.findByRole("option", { name: "Add driver" }));

    const crew = await screen.findByRole("dialog", { name: "Add driver" });
    await user.type(within(crew).getByLabelText(/^Name/), "Kamal Singh");
    await user.type(within(crew).getByLabelText(/^Mobile number/), "9822233344");
    await user.click(within(crew).getByRole("button", { name: "Add" }));
    await screen.findByText("Driver added");
    expect(posted(calls, "POST", "/transport/drivers")).toHaveLength(1);
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Add driver" })).not.toBeInTheDocument());

    // Back in the route, the new driver is already chosen; the route keeps what was typed.
    expect(within(route).getByRole("button", { name: /Driver/ })).toHaveTextContent("Kamal Singh");
    expect(within(route).getByLabelText(/^From/)).toHaveValue("Kolar");
    await user.click(within(route).getByRole("button", { name: "Add route" }));
    await screen.findByText("Route added");
    expect(posted(calls, "POST", "/transport/routes")[0].body).toMatchObject({ vehicleId: "v2", driverId: "d9" });
  });

  it("Enter in the last stop name adds the next stop and moves the cursor to it", async () => {
    const { user } = open("routes");
    await screen.findByRole("group", { name: "Arera Colony to School" });
    await user.click(screen.getByRole("button", { name: "Add route" }));
    const dialog = await screen.findByRole("dialog", { name: "Add route" });
    await user.type(within(dialog).getByLabelText("Stop 1 name"), "Kolar Road{Enter}");
    expect(within(dialog).getByLabelText("Stop 2 name")).toHaveFocus();
  });

  it("changing a route opens it with its stops; a stop can be taken away", async () => {
    const { calls, user } = open("routes", { "PATCH /transport/routes/r1": (body) => ({ ...ROUTE, ...(body as object) }) });
    await screen.findByRole("group", { name: "Arera Colony to School" });
    await user.click(screen.getByRole("button", { name: "Change Arera Colony to School" }));
    const dialog = await screen.findByRole("dialog", { name: "Change Arera Colony to School" });
    expect(within(dialog).getByLabelText("Stop 1 name")).toHaveValue("Arera Colony");
    expect(clockOf(within(dialog).getByLabelText("Stop 2 pick-up time"))).toBe("7:25 AM");
    await user.click(within(dialog).getByRole("button", { name: "Remove stop 2" }));
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await screen.findByText("Route saved");
    const body = posted(calls, "PATCH", "/transport/routes/r1")[0].body as { stops: { name: string }[]; vehicleId: string };
    expect(body.stops.map((s) => s.name)).toEqual(["Arera Colony"]);
    expect(body).toMatchObject({ vehicleId: "v1", from: "Arera Colony", to: "School" });
    expect(body).toMatchObject({ driverId: null }); // Bus 1 has its driver already: nothing to give
  });

  it("Change driver, only today: any working driver, the reason is optional, and the usual driver is not offered as a stand-in", async () => {
    const { calls, user } = open("routes", { "PUT /transport/vehicles/v1/driver-today": () => ({ vehicleId: "v1", today: { id: "d3", name: "Mohan Lal", mobile: "9811122233", reason: "" } }) });
    await screen.findByRole("group", { name: "Arera Colony to School" });
    await user.click(screen.getByRole("button", { name: "Change driver of Arera Colony to School" }));
    const dialog = await screen.findByRole("dialog", { name: "Change driver of Arera Colony to School" });
    await user.click(within(dialog).getByRole("button", { name: "Change driver" }));
    expect(await within(dialog).findByText("Choose the driver")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: /Driver/ }));
    expect(screen.queryByRole("option", { name: /Ramesh Yadav/ })).not.toBeInTheDocument();
    await user.click(await screen.findByRole("option", { name: /Mohan Lal/ }));
    await user.click(within(dialog).getByRole("button", { name: "Change driver" }));
    await screen.findByText("Driver changed for today");
    expect(posted(calls, "PUT", "/transport/vehicles/v1/driver-today")[0].body).toEqual({ driverId: "d3", reason: "" });
  });

  it("Change driver, permanently: changes the bus own driver, with no reason box", async () => {
    const { calls, user } = open("routes", { "PATCH /transport/vehicles/v1": (body) => ({ ...BUS, ...(body as object) }) });
    await screen.findByRole("group", { name: "Arera Colony to School" });
    await user.click(screen.getByRole("button", { name: "Change driver of Arera Colony to School" }));
    const dialog = await screen.findByRole("dialog", { name: "Change driver of Arera Colony to School" });
    await user.click(within(dialog).getByRole("button", { name: /Only today/ }));
    await user.click(await screen.findByRole("option", { name: "Permanently" }));
    expect(within(dialog).queryByLabelText(/^Reason/)).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: /Driver/ }));
    await user.click(await screen.findByRole("option", { name: /Mohan Lal/ }));
    await user.click(within(dialog).getByRole("button", { name: "Change driver" }));
    await screen.findByText("Driver changed");
    expect(posted(calls, "PATCH", "/transport/vehicles/v1")[0].body).toEqual({ driverId: "d3" });
  });

  it("a route with a stand-in today says so, with the reason", async () => {
    open("routes", { "GET /transport/routes": () => ({ items: [{ ...ROUTE, cover: { id: "d3", name: "Mohan Lal", mobile: "9811122233", isActive: true, reason: "Ramesh is ill" } }] }) });
    const card = await screen.findByRole("group", { name: "Arera Colony to School" });
    expect(within(card).getByText("Mohan Lal · 9811122233")).toBeInTheDocument();
    expect(within(card).getByText(/Today only, instead of Ramesh Yadav/)).toHaveTextContent("(Ramesh is ill)");
  });

  it("a person who may only see transport reads the routes", async () => {
    open("routes", {}, { role: "receptionist", permissions: ["transport.view"] });
    await screen.findByRole("group", { name: "Arera Colony to School" });
    expect(screen.queryByRole("button", { name: "Add route" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Change / })).not.toBeInTheDocument();
  });
});


describe("Transport > Routes > students on a route", () => {
  const ASHA = { studentId: "s1", name: "Asha Verma", admissionNumber: "ADM-1", classLabel: "Class 5 - A", stopName: "Arera Colony", stopKnown: true };
  const riders = (items: RouteRiders["items"]): RouteRiders => ({ route: { id: "r1", name: ROUTE.name, isActive: true, stops: ["Arera Colony", "Shahpura"] }, seats: 2, items });
  const KABIR: StudentChoice = { id: "s2", name: "Kabir Rao", admissionNumber: "ADM-2", classLabel: "Class 5 - A", route: null };
  const MIRA: StudentChoice = { id: "s3", name: "Mira Shah", admissionNumber: "ADM-3", classLabel: "Class 1", route: "Route 2" };

  const openRiders = async (extra: Record<string, Handler> = {}) => {
    const view = open("routes", { "GET /transport/routes/r1/riders": () => riders([ASHA]), ...extra });
    await screen.findByRole("group", { name: "Arera Colony to School" });
    await view.user.click(screen.getByRole("button", { name: "Students on Arera Colony to School" }));
    return { ...view, dialog: await screen.findByRole("dialog", { name: "Students on Arera Colony to School" }) };
  };

  it("the route card says how many ride it, and the dialog lists them with their class, stop and the seats used", async () => {
    const { dialog } = await openRiders();
    // The page behind an open dialog is hidden from the accessibility tree.
    expect(screen.getByRole("button", { name: "Students on Arera Colony to School", hidden: true })).toHaveTextContent("1");
    const list = await within(dialog).findByRole("region", { name: "Students on this route" });
    expect(within(list).getByText("Asha Verma")).toBeInTheDocument();
    expect(within(list).getByText("Class 5 - A · ADM-1")).toBeInTheDocument();
    expect(within(list).getByText("Arera Colony")).toBeInTheDocument();
    expect(within(list).getByText("1 of 2 seats")).toBeInTheDocument();
  });

  it("finds a student by what is typed, says the bus a student already rides, and adds them at the stop chosen", async () => {
    const { calls, user, dialog } = await openRiders({
      "GET /transport/students/search": (_b, q) => ({ items: q.get("q") === "mir" ? [MIRA] : [KABIR] }),
      "POST /transport/routes/r1/riders": () => riders([ASHA]),
    });
    const add = within(dialog).getByRole("button", { name: "Add to route" });
    expect(add).toBeDisabled();
    await user.type(within(dialog).getByPlaceholderText("Search a student"), "mir");
    await user.click(await within(dialog).findByRole("button", { name: /Mira Shah/ }));
    expect(within(dialog).getByText(/Rides Route 2 now: adding moves them here/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Change student" }));
    await user.clear(within(dialog).getByPlaceholderText("Search a student"));
    await user.type(within(dialog).getByPlaceholderText("Search a student"), "kabir");
    await user.click(await within(dialog).findByRole("button", { name: /Kabir Rao/ }));
    // The stop is still to choose, so it cannot be added yet.
    expect(add).toBeDisabled();
    await user.click(within(dialog).getByRole("button", { name: /Boards at/ }));
    await user.click(await screen.findByRole("option", { name: "Shahpura" }));
    await user.click(add);
    await screen.findByText("Kabir Rao added to Arera Colony to School");
    expect(posted(calls, "POST", "/transport/routes/r1/riders")[0].body).toEqual({ studentId: "s2", stopName: "Shahpura" });
  });

  it("says when no student matches", async () => {
    const { user, dialog } = await openRiders({ "GET /transport/students/search": () => ({ items: [] }) });
    await user.type(within(dialog).getByPlaceholderText("Search a student"), "zzz");
    expect(await within(dialog).findByText(/No student matches/)).toBeInTheDocument();
  });

  it("takes a student off the route, and says so in words when the server refuses", async () => {
    const { calls, user, dialog } = await openRiders({ "DELETE /transport/routes/r1/riders/s1": () => riders([]) });
    await user.click(await within(dialog).findByRole("button", { name: "Take Asha Verma off the route" }));
    await user.click(await screen.findByRole("button", { name: /^Yes/ }));
    await screen.findByText("Asha Verma taken off Arera Colony to School");
    expect(posted(calls, "DELETE", "/transport/routes/r1/riders/s1")).toHaveLength(1);
  });

  it("a rider whose stop was renamed is said not to be on the route now", async () => {
    await openRiders({ "GET /transport/routes/r1/riders": () => riders([{ ...ASHA, stopName: "Arera Chowk", stopKnown: false }]) });
    expect(await screen.findByText("Arera Chowk (not on the route now)")).toBeInTheDocument();
  });

  it("a route with no stops asks for stops first", async () => {
    open("routes", { "GET /transport/routes": () => ({ items: [{ ...ROUTE, stops: [] }] }), "GET /transport/routes/r1/riders": () => riders([]) });
    const user = userEvent.setup();
    await screen.findByRole("group", { name: "Arera Colony to School" });
    await user.click(screen.getByRole("button", { name: "Students on Arera Colony to School" }));
    const dialog = await screen.findByRole("dialog", { name: "Students on Arera Colony to School" });
    expect(within(dialog).getByText(/has no stops yet/)).toBeInTheDocument();
    await waitFor(() => expect(within(dialog).queryByRole("button", { name: "Add to route" })).not.toBeInTheDocument());
  });

  it("only a person who may change transport gets the button", async () => {
    open("routes", {}, { role: "receptionist", permissions: ["transport.view"] });
    await screen.findByRole("group", { name: "Arera Colony to School" });
    expect(screen.queryByRole("button", { name: /^Students on / })).not.toBeInTheDocument();
  });
});
