import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { useStudentForm } from "../../../../hooks/useStudentForm";
import { allApiSlices } from "../../../../redux/api/apiRoot";
import store from "../../../../redux/store";
import { fakeApi } from "../../../../test/fakeApi";
import type { BusChoice } from "../../../../types";
import { emptyStudentForm, type StudentFormValues } from "../../../../utils/students";
import { SchoolBusCard } from "../SchoolBusCard";

const ROUTES: BusChoice[] = [
  { id: "r1", name: "Arera Colony to School", vehicle: "BUS 1", stops: ["Arera Colony", "Shahpura"] },
  { id: "r2", name: "Kolar Road to School", vehicle: "Bus 2", stops: ["Kolar Road"] },
];

function Card({ initial }: { initial?: Partial<StudentFormValues> }) {
  const form = useStudentForm({ ...emptyStudentForm(), ...initial }, { mode: "admit", classHasSections: () => false });
  const b = form.values.schoolBus;
  return (
    <>
      <SchoolBusCard form={form} index={0} />
      <output aria-label="bus">{`${b.on}|${b.routeId}|${b.stop}`}</output>
    </>
  );
}
const open = (routes: BusChoice[], initial?: Partial<StudentFormValues>) => {
  fakeApi({ "GET /students/bus-choices": () => ({ items: routes }) });
  render(
    <Provider store={store}>
      <Card initial={initial} />
    </Provider>
  );
};

afterEach(() => {
  cleanup();
  for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
});

describe("the school bus card of a student", () => {
  it("ticks School bus needed and chooses the route (with its bus): no boarding stop is asked, the route's stops are shown", async () => {
    const user = userEvent.setup();
    open(ROUTES);
    await user.click(await screen.findByRole("switch", { name: "School bus needed" }));
    expect(screen.getByLabelText("bus")).toHaveTextContent("true||");
    expect(screen.queryByRole("list", { name: "Stops on this route" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Route/ }));
    await user.click(await screen.findByRole("option", { name: "Arera Colony to School · BUS 1" }));
    expect(screen.queryByRole("button", { name: /Boarding stop/ })).not.toBeInTheDocument();
    expect(screen.getByLabelText("bus")).toHaveTextContent("true|r1|");
    const stops = within(screen.getByRole("list", { name: "Stops on this route" })).getAllByRole("listitem");
    expect(stops.map((s) => s.textContent)).toEqual(["1Arera Colony", "2Shahpura"]);

    // Another route shows its own stops; switching off forgets the route.
    await user.click(screen.getByRole("button", { name: /Route/ }));
    await user.click(await screen.findByRole("option", { name: "Kolar Road to School · Bus 2" }));
    expect(screen.getByLabelText("bus")).toHaveTextContent("true|r2|");
    expect(within(screen.getByRole("list", { name: "Stops on this route" })).getAllByRole("listitem").map((s) => s.textContent)).toEqual(["1Kolar Road"]);
    await user.click(screen.getByRole("switch", { name: "School bus needed" }));
    expect(screen.getByLabelText("bus")).toHaveTextContent("false||");
  });

  it("a route that has no stops written shows no stops list", async () => {
    const user = userEvent.setup();
    open([{ id: "r3", name: "Gwalior bypass to Kidzee", vehicle: "Bus 1", stops: [] }]);
    await user.click(await screen.findByRole("switch", { name: "School bus needed" }));
    await user.click(screen.getByRole("button", { name: /Route/ }));
    await user.click(await screen.findByRole("option", { name: "Gwalior bypass to Kidzee · Bus 1" }));
    expect(screen.getByLabelText("bus")).toHaveTextContent("true|r3|");
    expect(screen.queryByRole("list", { name: "Stops on this route" })).not.toBeInTheDocument();
  });

  it("is no card where the school has no route and the child has no bus, and stays for a child who has one", async () => {
    open([]);
    await screen.findByLabelText("bus");
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByText("School bus")).not.toBeInTheDocument();
    cleanup();
    open([], { schoolBus: { on: true, routeId: "r1", stop: "Shahpura" } });
    expect(await screen.findByText("School bus")).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: /Route/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Boarding stop/ })).not.toBeInTheDocument();
  });
});
