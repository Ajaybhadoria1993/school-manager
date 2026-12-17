import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { generateDay, DEFAULT_SETUP } from "../../../utils/timings";
import type { SchoolSteps } from "../../../types";
import { StepReview } from "../StepReview";

/** The last screen before the form is sent: a summary, then a card for each step with its own Edit. */

const USUAL = generateDay(DEFAULT_SETUP).slots;
const plan = (medium: string, over: object = {}) => ({
  medium,
  lowestClass: "Nursery",
  highestClass: "2",
  seniorStreams: [] as string[],
  classes: ["Nursery", "LKG", "UKG", "Class 1", "Class 2"].map((name, i) => ({ name, sections: 2, seats: 30, ...(i < 2 ? { room: `10${i + 1}` } : {}) })),
  week: { days: [1, 2, 3, 4, 5, 6], usual: USUAL, saturday: null },
  ...over,
});

const steps = (boards: SchoolSteps[1]["boards"]): SchoolSteps => ({
  1: {
    schoolName: "Ganesha Public School",
    schoolType: "Private",
    boards,
    lowestClass: "Nursery",
    highestClass: "2",
    approxStudents: 600,
    sessionStartMonth: 4,
    academicYear: { name: "2026-2027", startDate: "2026-04-01", endDate: "2027-03-31", status: null },
    udiseCode: "",
    establishedYear: null,
    logoUrl: "",
  },
  2: { addressLine1: "12 MG Road", addressLine2: "", city: "Bhopal", state: "Madhya Pradesh", pincode: "462001", division: "Bhopal", district: "Bhopal", schoolPhone: "9876543210", schoolEmail: "office@ganesha.in", website: "" },
  3: { adminName: "Anuj", designation: "Principal", designationOther: "", mobile: "9876543211", alternateMobile: "" },
  4: { confirmed: false },
});

const cbse = (...plans: ReturnType<typeof plan>[]) => ({ board: "CBSE", stateBoard: "", otherBoard: "", affiliationNumber: "", mediums: plans.map((p) => p.medium), plans });

function show(boards: unknown[] = [cbse(plan("English"))], over: { confirmed?: boolean; resubmit?: boolean; error?: string | null; missingSteps?: number[] } = {}) {
  const mocks = { onConfirmedChange: vi.fn(), onEdit: vi.fn(), onBack: vi.fn(), onSubmit: vi.fn() };
  render(<StepReview steps={steps(boards as never)} confirmed={false} submitting={false} resubmit={false} error={null} missingSteps={[]} {...over} {...mocks} />);
  return { ...mocks, user: userEvent.setup() };
}

afterEach(() => cleanup());

const part = (name: string) => within(screen.getByRole("region", { name }));

describe("a card for each step", () => {
  it("are School Details, Academic Year, Class Sections and Your Profile, in the order they were filled in", () => {
    show();
    expect(screen.getAllByRole("region").map((r) => r.getAttribute("aria-label"))).toEqual(["School Details", "Academic Year", "Class Sections", "Your Profile"]);
  });

  it("sums the school up at the top: its name, type and session, and its figures", () => {
    show();
    expect(screen.getByText("Private · Session 2026-2027 · Bhopal, Madhya Pradesh")).toBeInTheDocument();
    for (const [label, value] of [["Medium", "1"], ["Classes", "5"], ["Seats", "300"]]) {
      expect(screen.getByText(label, { selector: "p" }).previousElementSibling).toHaveTextContent(value);
    }
  });

  it("School Details holds the school, its address and contact", () => {
    show();
    const card = part("School Details");
    expect(card.getByText("Ganesha Public School")).toBeInTheDocument();
    expect(card.getByRole("heading", { name: "Address and contact" })).toBeInTheDocument();
    expect(card.getByText("12 MG Road")).toBeInTheDocument();
    expect(card.getByText("+91 98765 43210")).toBeInTheDocument();
  });

  it("Your Profile says who is registering the school", () => {
    show();
    const card = part("Your Profile");
    expect(card.getByText("Anuj")).toBeInTheDocument();
    expect(card.getByText("Principal")).toBeInTheDocument();
  });

  it("Academic Year holds the year, the session and the boards", () => {
    show();
    const card = part("Academic Year");
    expect(card.getByText("2026-2027")).toBeInTheDocument();
    expect(card.getByText("CBSE (English)")).toBeInTheDocument();
  });

  it("Class Sections says a medium's classes, sections, seats, rooms, days and timing, so the school can check them", () => {
    show();
    const card = part("Class Sections");
    expect(card.getByRole("heading", { name: "English Medium" })).toBeInTheDocument();
    expect(card.getByText("Nursery to 2nd · 5 classes")).toBeInTheDocument();
    expect(card.getByText("10 sections · 300 seats in all")).toBeInTheDocument();
    expect(card.getByText("2 of 5 classes have a room")).toBeInTheDocument();
    expect(card.getByText("Mon to Sat")).toBeInTheDocument();
    expect(card.getByText(/^\d{1,2}:\d\d (AM|PM) to \d{1,2}:\d\d (AM|PM)$/)).toBeInTheDocument();
  });

  it("each medium of a school with two boards is its own box, named with its board", () => {
    show([cbse(plan("English")), { board: "State Board", stateBoard: "M.P. Board", otherBoard: "", affiliationNumber: "", mediums: ["Hindi"], plans: [plan("Hindi")] }]);
    const card = part("Class Sections");
    expect(card.getByRole("heading", { name: "CBSE · English Medium" })).toBeInTheDocument();
    expect(card.getByRole("heading", { name: "M.P. Board · Hindi Medium" })).toBeInTheDocument();
  });

  it("lists the streams of a medium that has some, each on its own", () => {
    show([cbse(plan("English", { lowestClass: "11", highestClass: "12", seniorStreams: ["Science", "Commerce + Computer"], classes: [] }))]);
    const streams = within(part("Class Sections").getByRole("list", { name: "Streams" })).getAllByRole("listitem");
    expect(streams.map((li) => li.textContent)).toEqual(["Science", "Commerce + Computer"]);
  });

  it("says Not provided, in grey, for what was left empty", () => {
    show();
    expect(part("School Details").getAllByText("Not provided").length).toBeGreaterThan(0);
  });

  it("a school with no medium yet says so and sends the person to Class Sections", async () => {
    const { user, onEdit } = show([]);
    await user.click(screen.getByRole("button", { name: "Edit Classes and timing" }));
    expect(onEdit).toHaveBeenCalledWith(3);
  });
});

describe("the Edit buttons", () => {
  it("open the screen of their part: School Details, Academic Year, Class Sections, Your Profile", async () => {
    const { user, onEdit } = show();
    await user.click(screen.getByRole("button", { name: "Edit School" }));
    await user.click(screen.getByRole("button", { name: "Edit Address and contact" }));
    await user.click(screen.getByRole("button", { name: "Edit Academic year" }));
    await user.click(screen.getByRole("button", { name: "Edit English Medium" }));
    await user.click(screen.getByRole("button", { name: "Edit Registered by" }));
    expect(onEdit.mock.calls.map((c) => c[0])).toEqual([1, 1, 2, 3, 4]);
  });
});

describe("sending it", () => {
  it("needs the confirmation first", async () => {
    const { user, onConfirmedChange, onSubmit } = show();
    expect(screen.getByRole("button", { name: "Submit for approval" })).toBeDisabled();
    await user.click(screen.getByRole("checkbox"));
    expect(onConfirmedChange).toHaveBeenCalledWith(true);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("sends when it is confirmed, and says Resubmit after a school was sent back", async () => {
    const { user, onSubmit } = show([cbse(plan("English"))], { confirmed: true, resubmit: true });
    await user.click(screen.getByRole("button", { name: "Resubmit for approval" }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("Previous goes back, and what the server refused is shown", async () => {
    const { user, onBack } = show([cbse(plan("English"))], { error: "Something is wrong." });
    expect(screen.getByRole("alert")).toHaveTextContent("Something is wrong.");
    await user.click(screen.getByRole("button", { name: "Previous" }));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it("names the screens that are not finished, each a button that opens it", async () => {
    const { user, onEdit } = show([cbse(plan("English"))], { missingSteps: [1, 3] });
    const note = screen.getByText(/Some steps are not finished/);
    await user.click(within(note).getByRole("button", { name: "School Details" }));
    await user.click(within(note).getByRole("button", { name: "Your Profile" }));
    expect(onEdit.mock.calls.map((c) => c[0])).toEqual([1, 4]);
  });
});
