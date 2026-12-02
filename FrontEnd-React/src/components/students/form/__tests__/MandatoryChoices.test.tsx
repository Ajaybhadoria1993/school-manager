import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { useStudentForm } from "../../../../hooks/useStudentForm";
import { emptyStudentForm } from "../../../../utils/students";
import { StudentFields } from "../StudentFields";

/** A mandatory list offers no "Not given"; an optional one does, so it can be emptied again (2026-11-30). */

function Fields() {
  const form = useStudentForm(emptyStudentForm(), { mode: "admit", classHasSections: () => false });
  return (
    <MemoryRouter>
      <StudentFields form={form} mode="admit" index={0} />
    </MemoryRouter>
  );
}

async function optionsOf(placeholder: RegExp) {
  const user = userEvent.setup();
  render(<Fields />);
  await user.click(screen.getByRole("button", { name: placeholder }));
  return within(await screen.findByRole("listbox"))
    .getAllByRole("option")
    .map((o) => o.textContent);
}

describe("the lists of Add student", () => {
  it("a mandatory one (the category) has no Not given", async () => {
    expect(await optionsOf(/Select category/)).toEqual(["General", "OBC", "SC", "ST", "EWS", "Prefer not to say"]);
  });

  it("an optional one (the blood group) has it first", async () => {
    expect((await optionsOf(/blood group/i))[0]).toBe("Not given");
  });
});
