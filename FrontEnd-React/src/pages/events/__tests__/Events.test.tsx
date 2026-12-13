import { pdfAnswer, stubDownloads } from "../../../test/downloads";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { RouterProvider, createMemoryRouter } from "react-router";
import { ToastProvider } from "../../../components/ui/toast-context";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import { fakeApi, type Call, type Handler } from "../../../test/fakeApi";
import { signInAs, signOut } from "../../../test/session";
import type { EventStudent, SchoolEvent } from "../../../types";
import { todayInIndia } from "../../../utils/students";
import EventDetail from "../EventDetail";
import Events from "../Events";

/**
 * Events and functions (2026-12-07, owner: "Event & Function ka tab banao... annual function mein per student 500 rupaye... ise school fees se alag
 * rakhna"; the office takes the money, classes are chosen, compulsory or optional, no form). docs/events.md.
 */

const inDays = (n: number) => new Date(Date.parse(`${todayInIndia()}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const FIGURES = { students: 3, joining: 3, notJoining: 0, notAsked: 0, paid: 1, part: 0, due: 2, expected: 1500, collected: 500, left: 1000 };
const ANNUAL: SchoolEvent = {
  id: "e1",
  title: "Annual Function",
  startDate: inDays(10),
  endDate: inDays(10),
  everyone: true,
  classIds: [],
  classNames: [],
  note: "Come in white dress",
  charge: { amount: 500, dueDate: null },
  participation: "compulsory",
  status: "upcoming",
  createdBy: "Asha",
  figures: FIGURES,
};
const PICNIC: SchoolEvent = { ...ANNUAL, id: "e2", title: "Picnic", everyone: false, classIds: ["c1"], classNames: ["Class 1"], participation: "optional", figures: { ...FIGURES, joining: 1, notAsked: 2, paid: 0, due: 1, expected: 500, collected: 0, left: 500 } };
const child = (over: Partial<EventStudent>): EventStudent => ({ studentId: "s1", name: "Asha Verma", admissionNumber: "A1", classId: "c1", classLabel: "Class 1", left: false, guardian: { name: "Ravi Verma", mobile: "9876543210" }, choice: null, paid: 0, due: 500, status: "due", ...over });
const RECEIPT = { id: "r1", number: "EV/2026-2027/0001", eventId: "e1", eventTitle: "Annual Function", studentId: "s1", studentName: "Asha Verma", paidOn: todayInIndia(), amount: 500, mode: "cash", reference: null, note: null, receivedBy: "Asha", status: "valid", cancelled: null };

function openPage(at: string, permissions: string[] | null, handlers: Record<string, Handler>) {
  if (permissions) signInAs("receptionist", permissions);
  else signInAs("school_admin");
  const calls = fakeApi({
    "GET /academics/structure": () => ({ academicYear: { id: "y", name: "2026-2027" }, classes: [{ id: "c1", name: "Class 1", order: 1, departmentId: null, capacity: 40, sections: [] }], departments: [], totals: { departments: 0, classes: 1, sections: 0, seats: 40 } }),
    ...handlers,
  });
  const router = createMemoryRouter(
    [
      { path: "/events", element: <Events /> },
      { path: "/events/:id", element: <EventDetail /> },
    ],
    { initialEntries: [at] }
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

afterEach(() => {
  cleanup();
  for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
  signOut();
  vi.unstubAllGlobals();
});

const writes = (calls: Call[]) => calls.filter((c) => c.method !== "GET");

describe("the list of events", () => {
  it("shows each event with its days, for whom, its money and what came in", async () => {
    openPage("/events", null, { "GET /school-events": () => ({ year: { id: "y", name: "2026-2027", status: "active" }, items: [ANNUAL, PICNIC] }) });
    const annual = await screen.findByRole("link", { name: "Annual Function" });
    expect(annual).toHaveTextContent("Whole school");
    expect(annual).toHaveTextContent("₹500 a child · Every child");
    expect(annual).toHaveTextContent("₹500 of ₹1,500");
    expect(annual).toHaveTextContent("Paid 1 of 3");
    expect(annual).toHaveAttribute("href", "/events/e1");
    const picnic = screen.getByRole("link", { name: "Picnic" });
    expect(picnic).toHaveTextContent("Class 1");
    expect(picnic).toHaveTextContent("Those who say yes");
    expect(picnic).toHaveTextContent("2 not asked");
  });

  it("the school adds an event: name, day, money a child, and who takes part", async () => {
    const { calls, user } = openPage("/events", null, {
      "GET /school-events": () => ({ year: null, items: [] }),
      "POST /school-events": (body) => ({ ...ANNUAL, ...(body as object) }),
    });
    await user.click(await screen.findByRole("button", { name: "Add event" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Add event" }));
    await user.click(dialog.getByRole("button", { name: "Save event" }));
    expect(dialog.getByText("Write the name of the event")).toBeInTheDocument();
    expect(writes(calls)).toHaveLength(0);

    await user.type(dialog.getByLabelText(/^Name of the event/), "Annual Function");
    const day = dialog.getByRole("group", { name: /^Day/ });
    await user.click(within(day).getAllByRole("spinbutton")[0]);
    const when = inDays(10);
    await user.keyboard(`${when.slice(8, 10)}${when.slice(5, 7)}${when.slice(0, 4)}`);
    await user.type(dialog.getByLabelText(/^Money a child/), "500");
    await user.click(dialog.getByRole("radio", { name: "Those who say yes" }));
    await user.click(dialog.getByRole("button", { name: "Save event" }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(writes(calls)[0]).toMatchObject({ method: "POST", path: "/school-events", body: { title: "Annual Function", startDate: when, endDate: null, classIds: [], note: null, charge: { amount: 500, dueDate: null }, participation: "optional" } });
  });

  it("the desk (look and take money) gets no Add event", async () => {
    openPage("/events", ["events.view", "events.collect"], { "GET /school-events": () => ({ year: null, items: [ANNUAL] }) });
    await screen.findByRole("link", { name: "Annual Function" });
    expect(screen.queryByRole("button", { name: "Add event" })).toBeNull();
  });
});

describe("one event", () => {
  it("lists its children with what they paid; Take money takes what is due and gives the receipt", async () => {
    const { calls, user } = openPage("/events/e1", ["events.view", "events.collect"], {
      "GET /school-events/e1": () => ANNUAL,
      "GET /school-events/e1/students": () => ({ items: [child({}), child({ studentId: "s2", name: "Kabir Rao", paid: 500, due: 0, status: "paid" })], count: 2 }),
      "POST /school-events/e1/students/s1/payments": () => RECEIPT,
    });
    const table = await screen.findByRole("table", { name: "Children" });
    const kabir = within(table).getByRole("row", { name: "Kabir Rao" });
    expect(kabir).toHaveTextContent("Paid");
    expect(within(kabir).queryByRole("button", { name: /Take money/ })).toBeNull();
    // No Change or Take off for the desk.
    expect(screen.queryByRole("button", { name: "Change" })).toBeNull();

    await user.click(within(table).getByRole("button", { name: "Take money from Asha Verma" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Take money: Asha Verma" }));
    expect(dialog.getByLabelText(/^Amount/)).toHaveValue(500);
    await user.clear(dialog.getByLabelText(/^Amount/));
    await user.type(dialog.getByLabelText(/^Amount/), "600");
    await user.click(dialog.getByRole("button", { name: /^Take/ }));
    expect(dialog.getByText("Only ₹500 is still to pay")).toBeInTheDocument();
    await user.clear(dialog.getByLabelText(/^Amount/));
    await user.type(dialog.getByLabelText(/^Amount/), "500");
    await user.click(dialog.getByRole("button", { name: "Take ₹500" }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(writes(calls)[0]).toMatchObject({ path: "/school-events/e1/students/s1/payments", body: { amount: 500, mode: "cash", paidOn: todayInIndia() } });
    expect(await screen.findByRole("dialog", { name: "Receipt EV/2026-2027/0001" })).toBeInTheDocument();
  });

  it("an optional event: Yes and No say who takes part", async () => {
    const { calls, user } = openPage("/events/e2", ["events.view", "events.collect"], {
      "GET /school-events/e2": () => PICNIC,
      "GET /school-events/e2/students": () => ({ items: [child({ status: "not_asked", due: 0 })], count: 1 }),
      "POST /school-events/e2/students/s1/choice": () => child({ choice: "no", status: "not_joining", due: 0 }),
    });
    const row = within(await screen.findByRole("table", { name: "Children" })).getByRole("row", { name: "Asha Verma" });
    expect(row).toHaveTextContent("Not asked");
    await user.click(within(row).getByRole("button", { name: "Asha Verma is not joining" }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(writes(calls)[0]).toMatchObject({ path: "/school-events/e2/students/s1/choice", body: { joining: false } });
  });

  it("saves a receipt with one press on its line", async () => {
    const downloads = stubDownloads();
    const { user } = openPage("/events/e1?tab=receipts", null, {
      "GET /school-events/e1": () => ANNUAL,
      "GET /school-events/e1/receipts": () => ({ items: [RECEIPT] }),
      "GET /accounts/papers/event-receipt/r1": pdfAnswer("Event-1.pdf"),
    });
    await user.click(await screen.findByRole("button", { name: "Download EV/2026-2027/0001" }));
    await waitFor(() => expect(downloads.saved).toEqual(["Event-1.pdf"]));
  });

  it("the school cancels a receipt with a reason", async () => {
    const { calls, user } = openPage("/events/e1?tab=receipts", null, {
      "GET /school-events/e1": () => ANNUAL,
      "GET /school-events/e1/receipts": () => ({ items: [RECEIPT] }),
      "POST /school-events/e1/receipts/r1/cancel": () => ({ ...RECEIPT, status: "cancelled" }),
    });
    const table = await screen.findByRole("table", { name: "Receipts" });
    await user.click(within(table).getByRole("button", { name: "Cancel EV/2026-2027/0001" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Cancel EV/2026-2027/0001?" }));
    await user.type(dialog.getByLabelText(/^Why/), "Wrong child");
    await user.click(dialog.getByRole("button", { name: "Cancel receipt" }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(writes(calls)[0]).toMatchObject({ path: "/school-events/e1/receipts/r1/cancel", body: { reason: "Wrong child" } });
  });
});
