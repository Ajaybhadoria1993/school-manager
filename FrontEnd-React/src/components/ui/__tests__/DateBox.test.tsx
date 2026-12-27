import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { DateBox } from "../DateBox";

afterEach(cleanup);

const draw = (compact?: boolean) =>
  render(
    <>
      <span id="d-label">Due date</span>
      <DateBox id="d" label="Due date" compact={compact} value="2026-11-29" onChange={() => {}} />
    </>
  ).container;

describe("DateBox", () => {
  it("shows one calendar icon in the small box: the button that opens it", () => {
    const box = draw(true);
    expect(box.querySelectorAll(".lucide-calendar-days")).toHaveLength(1);
    expect(screen.getByRole("button")).toContainElement(box.querySelector(".lucide-calendar-days") as HTMLElement);
  });

  it("shows one calendar icon in the usual box too, inside the button that opens it, and keeps the clear button", () => {
    const box = draw();
    const icons = box.querySelectorAll(".lucide-calendar-days");
    expect(icons).toHaveLength(1);
    expect(icons[0].closest("button")).not.toBeNull();
    expect(screen.getByRole("button", { name: "Clear due date" })).toBeInTheDocument();
  });

  it("strikes out in its calendar the days before the first and after the last day allowed", async () => {
    const user = userEvent.setup();
    render(
      <>
        <span id="f-label">From</span>
        <DateBox id="f" label="From" value="2026-12-18" min="2026-12-18" max="2026-12-20" clearable={false} onChange={() => {}} />
      </>
    );
    await user.click(screen.getByRole("button"));
    const cell = async (day: string) => (await screen.findByText(day, { selector: "[role=gridcell] *, [role=gridcell]" })).closest("[aria-disabled], [role=gridcell]");
    expect(await cell("17")).toHaveAttribute("aria-disabled", "true");
    expect(await cell("21")).toHaveAttribute("aria-disabled", "true");
    expect(await cell("19")).not.toHaveAttribute("aria-disabled", "true");
  });
});
