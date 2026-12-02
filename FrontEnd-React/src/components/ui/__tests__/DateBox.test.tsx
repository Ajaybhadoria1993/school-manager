import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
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

  it("keeps the icon at the left of the usual box", () => {
    expect(draw().querySelector(".lucide-calendar-days")).not.toBeNull();
  });
});
