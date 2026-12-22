import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { ToastProvider } from "../../ui/toast-context";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import { AppThemeProvider } from "../../../theme/AppThemeProvider";
import { fakeApi, type Handler } from "../../../test/fakeApi";
import { signInAs, signOut } from "../../../test/session";
import type { SubjectChoices } from "../../../types";
import { StudentSubjectsDialog } from "../StudentSubjectsDialog";

const child = (id: string, name: string, over: Partial<SubjectChoices["students"][number]> = {}) => ({
  id,
  name,
  admissionNumber: `A-${id}`,
  rollNumber: null,
  takes: ["m", "s", "f", "c"],
  chosen: [],
  notTaking: [],
  pending: ["Third language"],
  marked: [],
  ...over,
});
const data = (over: Partial<SubjectChoices> = {}): SubjectChoices => ({
  classId: "c5",
  sectionId: "a",
  label: "Class 5 - A",
  canWrite: true,
  subjects: [
    { id: "m", name: "Mathematics", group: null },
    { id: "s", name: "Sanskrit", group: "Third language" },
    { id: "f", name: "French", group: "Third language" },
    { id: "c", name: "Computer", group: null },
  ],
  students: [child("1", "Asha Verma"), child("2", "Kabir Rao", { chosen: ["s"], notTaking: ["f"], pending: [] })],
  ...over,
});

function open(choices: SubjectChoices, extra: Record<string, Handler> = {}) {
  signInAs("school_admin");
  const calls = fakeApi({ "GET /subjects/choices": () => choices, ...extra });
  const onClose = vi.fn();
  render(
    <Provider store={store}>
      <AppThemeProvider>
        <ToastProvider>
          <StudentSubjectsDialog classId="c5" sectionId="a" label="Class 5 - A" onClose={onClose} />
        </ToastProvider>
      </AppThemeProvider>
    </Provider>
  );
  return { calls, onClose, user: userEvent.setup() };
}

afterEach(() => {
  cleanup();
  for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
  signOut();
  vi.unstubAllGlobals();
});

const saved = (calls: { method: string; body?: unknown }[]) => calls.filter((c) => c.method === "PUT").map((c) => c.body);

describe("Student subjects", () => {
  it("fills the children who have not chosen, leaves the ones who have, and saves only what changed", async () => {
    const { calls, user, onClose } = open(data(), { "PUT /subjects/choices": () => data() });
    const table = await screen.findByRole("table", { name: "Subjects of each student of Class 5 - A" });
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    await user.click(within(table).getByRole("button", { name: /Choose Third language for those not chosen/ }));
    await user.click(await screen.findByRole("option", { name: "French" }));
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(saved(calls)).toEqual([{ classId: "c5", sectionId: "a", students: [{ studentId: "1", takes: ["f"], notTaking: ["s"] }] }]);
  });

  it("takes a subject only some children have: None, then ticks", async () => {
    const { calls, user } = open(data(), { "PUT /subjects/choices": () => data() });
    await user.click(await screen.findByRole("button", { name: "Computer" }));
    await user.click(screen.getByRole("button", { name: "Nobody takes Computer" }));
    await user.click(screen.getByRole("checkbox", { name: "Asha Verma takes Computer" }));
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(saved(calls)).toHaveLength(1));
    expect(saved(calls)[0]).toEqual({ classId: "c5", sectionId: "a", students: [{ studentId: "2", takes: ["s"], notTaking: ["f", "c"] }] });
  });

  it("says why a save was refused and keeps what was picked", async () => {
    const refused = JSON.stringify({ success: false, message: "Asha Verma would have French and Sanskrit at the same time on 30 Dec. Move one of the papers first.", code: "CHOICE_CLASH" });
    const { user, onClose } = open(data(), { "PUT /subjects/choices": () => new Response(refused, { status: 409, headers: { "Content-Type": "application/json" } }) });
    await user.click(await screen.findByRole("button", { name: "Computer" }));
    await user.click(screen.getByRole("checkbox", { name: "Asha Verma takes Computer" }));
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Move one of the papers first");
    expect(screen.getByRole("checkbox", { name: "Asha Verma takes Computer" })).not.toBeChecked();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("is only looked at by someone who may not change it", async () => {
    open(data({ canWrite: false }));
    await screen.findByRole("table");
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Choose Third language/ })).toBeNull();
    // The cross at the corner, and Close in place of Cancel and Save.
    expect(screen.getAllByRole("button", { name: "Close" })).toHaveLength(2);
  });

  it("says what to do when the class studies nothing yet", async () => {
    open(data({ subjects: [] }));
    expect(await screen.findByText(/Set what this class studies first/)).toBeInTheDocument();
  });
});
