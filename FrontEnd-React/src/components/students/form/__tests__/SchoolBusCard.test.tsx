import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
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
  it("ticks School bus needed, then chooses the route (with its bus) and a stop of that route", async () => {
    const user = userEvent.setup();
    open(ROUTES);
    await user.click(await screen.findByRole("switch", { name: "School bus needed" }));
    expect(screen.getByLabelText("bus")).toHaveTextContent("true||");
    await user.click(screen.getByRole("button", { name: /Route/ }));
    await user.click(await screen.findByRole("option", { name: "Arera Colony to School · BUS 1" }));
    await user.click(screen.getByRole("button", { name: /Boarding stop/ }));
    expect(screen.queryByRole("option", { name: "Kolar Road" })).not.toBeInTheDocument();
    await user.click(await screen.findByRole("option", { name: "Shahpura" }));
    expect(screen.getByLabelText("bus")).toHaveTextContent("true|r1|Shahpura");

    // Another route forgets the old stop; switching off forgets both.
    await user.click(screen.getByRole("button", { name: /Route/ }));
    await user.click(await screen.findByRole("option", { name: "Kolar Road to School · Bus 2" }));
    expect(screen.getByLabelText("bus")).toHaveTextContent("true|r2|");
    await user.click(screen.getByRole("switch", { name: "School bus needed" }));
    expect(screen.getByLabelText("bus")).toHaveTextContent("false||");
  });

  it("is no card where the school has no route and the child has no bus, and stays for a child who has one", async () => {
    open([]);
    await screen.findByLabelText("bus");
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByText("School bus")).not.toBeInTheDocument();
    cleanup();
    open([], { schoolBus: { on: true, routeId: "r1", stop: "Shahpura" } });
    expect(await screen.findByText("School bus")).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: /Boarding stop/ })).toHaveTextContent("Shahpura");
  });
});
