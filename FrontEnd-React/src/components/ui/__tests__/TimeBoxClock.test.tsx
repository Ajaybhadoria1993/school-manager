import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { TimeBox } from "../TimeBox";

afterEach(() => cleanup());

function Page({ start = "13:00" }: { start?: string }) {
  const [value, setValue] = useState(start);
  return (
    <>
      <TimeBox label="Lunch from" value={value} onChange={setValue} />
      <output>{value || "none"}</output>
    </>
  );
}

/** The box is the same on every computer (2026-12-12): always AM / PM, whatever the browser's setting; what is saved stays "13:00". */
describe("the time box", () => {
  it("says 1:00 PM for 13:00, and a typed 2:20 pm is kept as 14:20", async () => {
    const user = userEvent.setup();
    render(<Page />);
    const box = screen.getByLabelText("Lunch from");
    expect(box).toHaveValue("1:00 PM");
    await user.clear(box);
    await user.type(box, "2:20 pm");
    expect(screen.getByRole("status")).toHaveTextContent("14:20");
    await user.tab();
    expect(box).toHaveValue("2:20 PM");
  });

  it("puts back the time it had when what is typed is no time", async () => {
    const user = userEvent.setup();
    render(<Page />);
    const box = screen.getByLabelText("Lunch from");
    await user.type(box, "xx");
    await user.tab();
    expect(box).toHaveValue("1:00 PM");
    expect(screen.getByRole("status")).toHaveTextContent("13:00");
  });

  it("the clock offers hours with AM and PM: 1 PM is one click, the minutes stay", async () => {
    const user = userEvent.setup();
    render(<Page start="10:30" />);
    await user.click(screen.getByRole("button", { name: "Pick Lunch from" }));
    const hours = within(await screen.findByRole("group", { name: "Hours" }));
    expect(hours.getByRole("button", { name: "10 AM" })).toHaveAttribute("aria-pressed", "true");
    await user.click(hours.getByRole("button", { name: "1 PM" }));
    expect(document.querySelector("output")).toHaveTextContent("13:30");
  });
});
