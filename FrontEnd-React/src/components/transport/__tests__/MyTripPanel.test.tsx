import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { ToastProvider } from "../../ui/toast-context";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import { fakeApi, type Call, type Handler } from "../../../test/fakeApi";
import { signInAs, signOut } from "../../../test/session";
import type { MyTrip } from "../../../types";
import { MyTripPanel } from "../MyTripPanel";
import { FeaturesOffContext } from "../../../features/featureFlags";

vi.mock("../LiveMap", () => ({ LiveMap: ({ vehicles }: { vehicles: { item: { number: string } }[] }) => <div aria-label="Map of the bus">pin {vehicles[0].item.number}</div> }));

const PLAN = [{ name: "Arera Colony to School", from: "Arera Colony", to: "School", morningStart: "07:10", afternoonStart: "14:30", stops: [{ name: "Arera Colony", pickupTime: "07:10", dropTime: "14:40" }, { name: "Shahpura", pickupTime: "07:25", dropTime: null }, { name: "School gate", pickupTime: "07:50", dropTime: null }] }];
const DRIVER = { name: "Hemant", mobile: "9234234324" };
const IDLE: MyTrip = {
  isDriver: true,
  message: null,
  vehicles: [{ id: "v1", number: "BUS 1", registrationNumber: "MP33 MB 5521", routes: ["Arera Colony to School"], plan: PLAN, from: null, driver: DRIVER, students: 12, speedLimitKmph: 40, position: null }],
  givenAway: [],
  drivers: [],
  running: null,
};
const RUNNING: MyTrip = { ...IDLE, running: { vehicleId: "v1", startedAt: "2026-12-15T02:00:00.000Z", paused: null } };
const PAUSED: MyTrip = { ...IDLE, running: { vehicleId: "v1", startedAt: "2026-12-15T02:00:00.000Z", paused: { since: "2026-12-15T02:30:00.000Z", reason: "Puncture" } } };

function open(trip: MyTrip, extra: Record<string, Handler> = {}, off: string[] = []) {
  signInAs("staff");
  const calls = fakeApi({ "GET /transport/my-trip": () => trip, ...extra });
  render(
    <Provider store={store}>
      <ToastProvider>
        <FeaturesOffContext.Provider value={off}>
          <MyTripPanel firstName="Hemant" />
        </FeaturesOffContext.Provider>
      </ToastProvider>
    </Provider>
  );
  return { calls, user: userEvent.setup() };
}
const posted = (calls: Call[], path: string) => calls.filter((c) => c.method === "POST" && c.path === path);

/** A browser that knows where it is (the trip only starts when the phone can say), and keeps the sent position away from the network. */
function stubGps(ok = true) {
  const getCurrentPosition = vi.fn((success: PositionCallback, failure: PositionErrorCallback) =>
    ok ? success({ coords: { latitude: 26.1, longitude: 77.5, speed: 5, heading: 90, accuracy: 10 } } as GeolocationPosition) : failure({ code: 1, PERMISSION_DENIED: 1, message: "denied" } as GeolocationPositionError)
  );
  vi.stubGlobal("navigator", { ...navigator, geolocation: { getCurrentPosition, watchPosition: vi.fn(() => 1), clearWatch: vi.fn() } });
  return getCurrentPosition;
}

afterEach(() => {
  cleanup();
  signOut();
  vi.unstubAllGlobals();
  window.localStorage.clear();
  for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
});

describe("My trip (the driver's home on the website)", () => {
  it("shows the bus, its route and the stops with their times, and only Start trip while no trip runs", async () => {
    // A set time: before the first pickup its name also shows as the next stop, and the test failed early in the morning.
    vi.spyOn(Date, "now").mockReturnValue(new Date(2026, 11, 15, 7, 15).getTime());
    open(IDLE);
    const panel = await screen.findByRole("region", { name: "My trip" });
    expect(within(panel).getAllByText("BUS 1").length).toBeGreaterThan(0);
    expect(within(panel).getByText("MP33 MB 5521")).toBeInTheDocument();
    expect(within(panel).getByText("Arera Colony → School")).toBeInTheDocument();
    expect(within(panel).getByText("Arera Colony")).toBeInTheDocument();
    expect(within(panel).getByText("Departure: 7:10 AM")).toBeInTheDocument();
    expect(within(panel).getByText("Arrival: 7:50 AM")).toBeInTheDocument();
    expect(within(panel).getByRole("button", { name: "Start trip" })).toBeInTheDocument();
    for (const name of ["Pause trip", "Resume trip", "End trip"]) expect(within(panel).queryByRole("button", { name })).not.toBeInTheDocument();
    vi.restoreAllMocks();
  });

  it("is laid out like the Bus Tracking page: greeting, the four figures, bus details, route stops and the students on the bus", async () => {
    vi.spyOn(Date, "now").mockReturnValue(new Date(2026, 11, 15, 7, 15).getTime());
    open(IDLE);
    const panel = await screen.findByRole("region", { name: "My trip" });
    expect(within(panel).getByRole("heading", { name: /Hemant!$/ })).toBeInTheDocument();
    expect(within(panel).getByText("Current location")).toBeInTheDocument();
    expect(within(panel).getByText("On route")).toBeInTheDocument();
    expect(within(panel).getByText("Due at school")).toBeInTheDocument();
    expect(within(panel).getByText("7:50 AM")).toBeInTheDocument();
    expect(within(panel).getByText("Live bus location")).toBeInTheDocument();
    expect(within(panel).getByText("Bus details")).toBeInTheDocument();
    expect(within(panel).getByText("9234234324")).toBeInTheDocument();
    expect(within(panel).getByText("Next stop", { selector: "span" })).toBeInTheDocument();
    expect(within(panel).getByText("12")).toBeInTheDocument();
    expect(within(panel).getByText(/Start the trip and the bus shows here/)).toBeInTheDocument();
    vi.restoreAllMocks();
  });

  it("puts the bus on the map once it has reported a position", async () => {
    stubGps();
    vi.spyOn(Date, "now").mockReturnValue(new Date(2026, 11, 15, 7, 15).getTime());
    const position = { lat: 25.43, lng: 77.66, speedKmph: 12, heading: null, recordedAt: new Date(Date.now()).toISOString(), isLive: true };
    open({ ...RUNNING, vehicles: [{ ...RUNNING.vehicles[0], position }] });
    expect(await screen.findByLabelText("Map of the bus")).toHaveTextContent("pin BUS 1");
    expect(screen.getByText("Live · 12 km/h")).toBeInTheDocument();
    expect(screen.getByText("~35 min")).toBeInTheDocument(); // due at the school at 7:50
    vi.restoreAllMocks();
  });

  it("Start trip: the phone must know where it is first; then one request, and the key is kept for sending positions", async () => {
    const gps = stubGps();
    const { calls, user } = open(IDLE, { "POST /transport/my-trip/start": () => ({ key: "v1.secret", vehicle: { id: "v1", number: "BUS 1" }, startedAt: "2026-12-15T02:00:00.000Z" }) });
    await user.click(await screen.findByRole("button", { name: "Start trip" }));
    await screen.findByText("Trip started");
    expect(gps).toHaveBeenCalled();
    expect(posted(calls, "/transport/my-trip/start")[0].body).toEqual({ vehicleId: "v1" });
    expect(window.localStorage.getItem("school_erp_trip_key")).toContain("v1.secret");
  });

  it("Start trip is not sent when the location is blocked, and says so", async () => {
    stubGps(false);
    const { calls, user } = open(IDLE);
    await user.click(await screen.findByRole("button", { name: "Start trip" }));
    expect(await screen.findByText(/Location is blocked/)).toBeInTheDocument();
    expect(posted(calls, "/transport/my-trip/start")).toHaveLength(0);
  });

  it("a running trip offers Pause trip and End trip", async () => {
    stubGps();
    open(RUNNING);
    const panel = await screen.findByRole("region", { name: "My trip" });
    expect(within(panel).getByText("Live tracking")).toBeInTheDocument();
    expect(within(panel).getByRole("button", { name: "Pause trip" })).toBeInTheDocument();
    expect(within(panel).getByRole("button", { name: "End trip" })).toBeInTheDocument();
    expect(within(panel).queryByRole("button", { name: "Start trip" })).not.toBeInTheDocument();
    expect(within(panel).queryByRole("button", { name: "Resume trip" })).not.toBeInTheDocument();
  });

  it("Pause trip needs a reason, then one request carries it", async () => {
    stubGps();
    const { calls, user } = open(RUNNING, { "POST /transport/my-trip/pause": () => null });
    await user.click(await screen.findByRole("button", { name: "Pause trip" }));
    const dialog = await screen.findByRole("dialog", { name: "Pause trip" });
    await user.click(within(dialog).getByRole("button", { name: "Pause trip" }));
    expect(await within(dialog).findByText("Say why you are stopping")).toBeInTheDocument();
    expect(posted(calls, "/transport/my-trip/pause")).toHaveLength(0);
    await user.type(within(dialog).getByLabelText(/^Reason/), "Puncture");
    await user.click(within(dialog).getByRole("button", { name: "Pause trip" }));
    await screen.findByText("Trip paused");
    expect(posted(calls, "/transport/my-trip/pause")[0].body).toEqual({ reason: "Puncture" });
  });

  it("a paused trip says why and offers Resume trip and End trip", async () => {
    stubGps();
    const { calls, user } = open(PAUSED, { "POST /transport/my-trip/resume": () => null });
    const panel = await screen.findByRole("region", { name: "My trip" });
    expect(within(panel).getByText("Paused: Puncture")).toBeInTheDocument();
    expect(within(panel).queryByRole("button", { name: "Pause trip" })).not.toBeInTheDocument();
    await user.click(within(panel).getByRole("button", { name: "Resume trip" }));
    await screen.findByText("Trip resumed");
    expect(posted(calls, "/transport/my-trip/resume")).toHaveLength(1);
  });

  it("End trip asks once more, then ends it and forgets the key", async () => {
    stubGps();
    window.localStorage.setItem("school_erp_trip_key", JSON.stringify({ vehicleId: "v1", key: "v1.secret" }));
    const { calls, user } = open(RUNNING, { "POST /transport/my-trip/end": () => null });
    await user.click(await screen.findByRole("button", { name: "End trip" }));
    const ask = await screen.findByRole("dialog", { name: "End trip" });
    expect(posted(calls, "/transport/my-trip/end")).toHaveLength(0);
    await user.click(within(ask).getByRole("button", { name: "End trip" }));
    await screen.findByText("Trip ended");
    expect(posted(calls, "/transport/my-trip/end")).toHaveLength(1);
    expect(window.localStorage.getItem("school_erp_trip_key")).toBeNull();
  });

  it("says why there is nothing to start when the driver has no vehicle, and shows nothing for a person who is not a driver", async () => {
    open({ ...IDLE, vehicles: [], message: "No vehicle has you as its driver yet." });
    expect(await screen.findByText("No vehicle has you as its driver yet.")).toBeInTheDocument();
    cleanup();
    open({ ...IDLE, isDriver: false, vehicles: [] });
    await screen.findByText("", {}, { timeout: 50 }).catch(() => undefined);
    expect(screen.queryByRole("region", { name: "My trip" })).not.toBeInTheDocument();
  });
});

it("can still end a running trip after tracking is switched off, and greys the rest when no trip runs", async () => {
  const { calls, user } = open(RUNNING, { "POST /transport/my-trip/end": () => null }, ["busTracking"]);
  await screen.findByText(/turned off for your school/);
  expect(screen.queryByRole("button", { name: /Pause trip/ })).toBeNull();
  await user.click(screen.getByRole("button", { name: /End trip/ }));
  await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: /End trip/ }));
  expect(posted(calls, "/transport/my-trip/end")).toHaveLength(1);
});

it("is grey and dead for a school with tracking switched off and no trip", async () => {
  open(IDLE, {}, ["transport"]);
  const start = await screen.findByRole("button", { name: /Start trip/, hidden: true });
  expect(start.closest("[inert]")).not.toBeNull();
});
