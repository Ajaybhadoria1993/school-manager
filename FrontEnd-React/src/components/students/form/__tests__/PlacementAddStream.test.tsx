import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router";
import { useStudentForm } from "../../../../hooks/useStudentForm";
import store from "../../../../redux/store";
import { allApiSlices } from "../../../../redux/api/apiRoot";
import { fakeApi } from "../../../../test/fakeApi";
import type { AcademicStructure, ClassItem, StudentCapacity } from "../../../../types";
import { emptyStudentForm } from "../../../../utils/students";
import { PlacementFields } from "../PlacementFields";

/** Add student: a stream of Class 11 or 12 the school lacks is added from the class box (2026-11-30). */

const klass = (id: string, name: string, order: number): ClassItem => ({ id, name, order, departmentId: null, capacity: 45, sections: [] });
const CLASSES = [klass("c10", "Class 10", 10), klass("c11s", "Class 11 Science", 12)];
const structure: AcademicStructure = {
  academicYear: { id: "y1", name: "2026-2027" },
  settings: { sectionDetailsRequired: false },
  departments: [],
  classes: CLASSES,
  totals: { departments: 0, classes: CLASSES.length, sections: 0, seats: 90 },
};
const CAPACITY: StudentCapacity = { academicYear: { id: "y1", name: "2026-2027" }, sections: [], classes: [], totals: { students: 0, seats: 0, seatsLeft: 0, fullSections: 0, newAdmissions: 0, inactive: 0 } };

/** The class part inside a form, as on Add student: the window over it must never submit it. */
function Placement({ onSubmit }: { onSubmit: () => void }) {
  const form = useStudentForm(emptyStudentForm(), { mode: "admit", classHasSections: () => false });
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      <PlacementFields form={form} structure={structure} capacity={CAPACITY} onPickFull={() => {}} canAddStream />
      <output aria-label="the class of the form">{form.values.classId || "none"}</output>
    </form>
  );
}

function open() {
  const submitted = vi.fn();
  render(
    <Provider store={store}>
      <MemoryRouter>
        <Placement onSubmit={submitted} />
      </MemoryRouter>
    </Provider>
  );
  return { user: userEvent.setup(), submitted };
}

afterEach(() => {
  cleanup();
  for (const slice of allApiSlices) store.dispatch(slice.util.resetApiState());
  vi.unstubAllGlobals();
});

describe("adding a stream from Add student", () => {
  it("makes the stream's class from a name picked, and picks it for the student without submitting the form", async () => {
    const calls = fakeApi({ "POST /academics/classes": () => klass("c11b", "Class 11 Biology", 13) });
    const { user, submitted } = open();
    await user.click(screen.getByRole("radio", { name: "Class 11" }));
    await user.click(screen.getByRole("button", { name: "Add stream" }));
    const dialog = await screen.findByRole("dialog", { name: "Add a stream" });
    // The streams Class 11 has are not suggested again.
    const ideas = within(within(dialog).getByRole("group", { name: "Streams for Class 11" }));
    expect(ideas.queryByRole("button", { name: "Science" })).not.toBeInTheDocument();
    await user.click(ideas.getByRole("button", { name: "Biology" }));
    await user.click(within(dialog).getByRole("button", { name: "Add stream" }));

    await waitFor(() => expect(screen.getByLabelText("the class of the form")).toHaveTextContent("c11b"));
    expect(calls.find((c) => c.method === "POST")?.body).toEqual({ name: "Class 11 Biology", departmentId: null, capacity: 45, sectionCount: 0 });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(submitted).not.toHaveBeenCalled();
  });

  it("writes a name typed in small letters with capitals", async () => {
    const calls = fakeApi({ "POST /academics/classes": () => klass("c11cs", "Class 11 Computer Science", 13) });
    const { user } = open();
    await user.click(screen.getByRole("radio", { name: "Class 11" }));
    await user.click(screen.getByRole("button", { name: "Add stream" }));
    const dialog = await screen.findByRole("dialog", { name: "Add a stream" });
    await user.type(within(dialog).getByRole("textbox", { name: "Stream" }), "computer science");
    await user.click(within(dialog).getByRole("button", { name: "Add stream" }));
    await waitFor(() => expect(calls.find((c) => c.method === "POST")?.body).toMatchObject({ name: "Class 11 Computer Science" }));
  });

  it("asks for a name and refuses one the class has, sending nothing", async () => {
    const calls = fakeApi({});
    const { user } = open();
    await user.click(screen.getByRole("radio", { name: "Class 11" }));
    await user.click(screen.getByRole("button", { name: "Add stream" }));
    const dialog = await screen.findByRole("dialog", { name: "Add a stream" });
    await user.click(within(dialog).getByRole("button", { name: "Add stream" }));
    expect(within(dialog).getByText("Enter the stream")).toBeInTheDocument();
    await user.type(within(dialog).getByRole("textbox", { name: "Stream" }), "science");
    await user.click(within(dialog).getByRole("button", { name: "Add stream" }));
    expect(within(dialog).getByText("Class 11 Science is already there")).toBeInTheDocument();
    expect(calls).toHaveLength(0);
  });
});
