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
  it("shows one calendar in the small box: the button that opens it, with no second icon to run over the year", () => {
    const box = draw(true);
    expect(box.querySelector(".lucide-calendar-days")).toBeNull();
    expect(screen.getByRole("button")).toBeInTheDocument();
  });

  it("can drop only the left icon, and keeps the clear button (two boxes side by side in a window)", () => {
    const box = render(
      <>
        <span id="t-label">Till</span>
        <DateBox id="t" label="Till" leadingIcon={false} value="2026-11-29" onChange={() => {}} />
      </>
    ).container;
    expect(box.querySelector(".lucide-calendar-days")).toBeNull();
    expect(screen.getByRole("button", { name: "Clear till" })).toBeInTheDocument();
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

  it("keeps the icon at the left of the usual box", () => {
    expect(draw().querySelector(".lucide-calendar-days")).not.toBeNull();
  });
});
