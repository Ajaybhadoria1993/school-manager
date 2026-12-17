import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { Provider } from "react-redux";
import { allApiSlices } from "../../../../redux/api/apiRoot";
import store from "../../../../redux/store";
import { fakeApi } from "../../../../test/fakeApi";
import type { RollCheck, RollCheckQuery } from "../../../../types";
import { RollNumberNote } from "../RollNumberNote";

const QUERY: RollCheckQuery = { rollNumber: 5, classId: "c5", sectionId: "a" };
const show = (query: RollCheckQuery | null) =>
  render(
    <Provider store={store}>
      <RollNumberNote query={query} />
    </Provider>
  );

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
});

describe("who has the roll number that is typed", () => {
  it("names the student who has it in the same class, and the ones of other classes who have the same number", async () => {
    const calls = fakeApi({
      "GET /students/roll-check": (): RollCheck => ({
        sameSection: { id: "s1", name: "Asha Verma" },
        others: [
          { id: "s2", name: "Chitra Verma", className: "Class 1", sectionName: null },
          { id: "s3", name: "Bela Verma", className: "Class 5", sectionName: "B" },
        ],
      }),
    });
    show(QUERY);
    expect(await screen.findByText(/Roll number 5 is already Asha Verma's in this class/)).toBeInTheDocument();
    expect(screen.getByText(/Same roll number in other classes: Chitra Verma \(Class 1\), Bela Verma \(Class 5 B\)/)).toBeInTheDocument();
    // One small read, with exactly what the box holds.
    expect(calls.filter((c) => c.path === "/students/roll-check")).toHaveLength(1);
    expect(calls[0].query).toContain("rollNumber=5");
    expect(calls[0].query).toContain("classId=c5");
  });

  it("says nothing for a number nobody has, and asks nothing while there is no number", async () => {
    const calls = fakeApi({ "GET /students/roll-check": (): RollCheck => ({ sameSection: null, others: [] }) });
    const view = show(QUERY);
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(view.container).toBeEmptyDOMElement();
    cleanup();
    const none = show(null);
    await new Promise((r) => setTimeout(r, 600));
    expect(calls).toHaveLength(1);
    expect(none.container).toBeEmptyDOMElement();
  });
});
