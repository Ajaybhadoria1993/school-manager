import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { allApiSlices } from "../../../../redux/api/apiRoot";
import store from "../../../../redux/store";
import { fakeApi } from "../../../../test/fakeApi";
import { signInAs, signOut } from "../../../../test/session";
import { StudentFeedbackCard } from "../StudentFeedbackCard";
import { ToastProvider } from "../../../ui/toast-context";

/** Feedback about a child (2026-12-18): the teachers' notes, read by the school on the student's page; never written here. */

const NOTES = {
  canSeeAll: true,
  items: [
    { id: "n2", text: "Needs to sit in front", createdAt: "2026-12-18T10:36:00.000Z", author: { name: "Dev Patel" }, mine: false },
    { id: "n1", text: "Reads well", createdAt: "2026-12-17T05:00:00.000Z", author: { name: "Meena Singh" }, mine: false },
  ],
};

function show(who: "school_admin" | "principal" | "receptionist" | "teacher", feedback: unknown = NOTES) {
  signInAs(who);
  const calls = fakeApi({ "GET /classroom/feedback": () => feedback });
  render(
    <Provider store={store}>
      <ToastProvider>
        <StudentFeedbackCard studentId="s1" />
      </ToastProvider>
    </Provider>,
  );
  return calls;
}

afterEach(() => {
  cleanup();
  signOut();
  vi.unstubAllGlobals();
  for (const slice of allApiSlices) store.dispatch(slice.util.resetApiState());
});

describe("feedback on a student's page", () => {
  it("the school admin reads every note with who wrote it, the day and the time, newest first", async () => {
    const calls = show("school_admin");
    expect(await screen.findByText("Needs to sit in front")).toBeInTheDocument();
    expect(screen.getByText("Dev Patel · 18 Dec, 4:06 pm")).toBeInTheDocument();
    expect(screen.getByText("Meena Singh · 17 Dec, 10:30 am")).toBeInTheDocument();
    const texts = screen.getAllByText(/Needs to sit in front|Reads well/).map((n) => n.textContent);
    expect(texts).toEqual(["Needs to sit in front", "Reads well"]);
    expect(calls.filter((c) => c.path === "/classroom/feedback").map((c) => c.query)).toEqual(["?studentId=s1"]);
  });

  it("says there is none yet, and has no box to write one", async () => {
    show("principal", { canSeeAll: true, items: [] });
    expect(await screen.findByText("No feedback yet.")).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("anyone else sees no card and asks for nothing", () => {
    const calls = show("receptionist");
    expect(screen.queryByRole("region", { name: "Feedback" })).not.toBeInTheDocument();
    expect(calls).toHaveLength(0);
  });
});
