import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { TimeBox } from "../TimeBox";
import { clockOf, setClock } from "../../../test/clock";

afterEach(() => cleanup());

function Page({ start = "13:00", clearable = false }: { start?: string; clearable?: boolean }) {
  const [value, setValue] = useState(start);
  return (
    <>
      <TimeBox label="Lunch from" value={value} onChange={setValue} clearable={clearable} />
      <output>{value || "none"}</output>
    </>
  );
}

const box = () => screen.getByRole("group", { name: "Lunch from" });

/** The box is the same on every computer (2026-12-24): hour, minute and AM / PM picked one by one, always 12-hour; what is saved stays "13:00". */
describe("the time box", () => {
  it("shows the time as hour, minute and AM / PM, never the 24-hour clock", () => {
    render(<Page />);
    expect(clockOf(box())).toBe("1:00 PM");
    expect(screen.getByRole("button", { name: "Lunch from PM" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Lunch from AM" })).toHaveAttribute("aria-pressed", "false");
  });

  it("the hour pick keeps the minutes and the AM / PM", async () => {
    const user = userEvent.setup();
    render(<Page start="14:35" />);
    await user.click(screen.getByRole("button", { name: /Lunch from hour/ }));
    await user.click(await screen.findByRole("option", { name: "09" }));
    expect(screen.getByRole("status")).toHaveTextContent("21:35");
  });

  it("the minute pick offers every minute and keeps the hour", async () => {
    const user = userEvent.setup();
    render(<Page start="09:15" />);
    await user.click(screen.getByRole("button", { name: /Lunch from minute/ }));
    expect(await screen.findAllByRole("option")).toHaveLength(60);
    await user.click(screen.getByRole("option", { name: "35" }));
    expect(screen.getByRole("status")).toHaveTextContent("09:35");
  });

  it("AM and PM switch the half of the day and keep the clock face", async () => {
    const user = userEvent.setup();
    render(<Page start="09:35" />);
    await user.click(screen.getByRole("button", { name: "Lunch from PM" }));
    expect(screen.getByRole("status")).toHaveTextContent("21:35");
    await user.click(screen.getByRole("button", { name: "Lunch from AM" }));
    expect(screen.getByRole("status")).toHaveTextContent("09:35");
  });

  it("12 is noon with PM and midnight with AM", async () => {
    render(<Page start="09:00" />);
    await setClock(box(), "12:00");
    expect(screen.getByRole("status")).toHaveTextContent("12:00");
    await setClock(box(), "00:30");
    expect(screen.getByRole("status")).toHaveTextContent("00:30");
    expect(clockOf(box())).toBe("12:30 AM");
  });

  it("one pick on an empty box already gives a whole school-day time", async () => {
    const user = userEvent.setup();
    render(<Page start="" />);
    expect(clockOf(box())).toBe("");
    await user.click(screen.getByRole("button", { name: /Lunch from hour/ }));
    await user.click(await screen.findByRole("option", { name: "09" }));
    expect(screen.getByRole("status")).toHaveTextContent("09:00");
  });

  it("an hour of the afternoon on an empty box is PM", async () => {
    const user = userEvent.setup();
    render(<Page start="" />);
    await user.click(screen.getByRole("button", { name: /Lunch from hour/ }));
    await user.click(await screen.findByRole("option", { name: "02" }));
    expect(screen.getByRole("status")).toHaveTextContent("14:00");
  });

  it("a cross empties an optional time", async () => {
    const user = userEvent.setup();
    render(<Page clearable />);
    await user.click(screen.getByRole("button", { name: "Clear Lunch from" }));
    expect(screen.getByRole("status")).toHaveTextContent("none");
    expect(screen.queryByRole("button", { name: "Clear Lunch from" })).not.toBeInTheDocument();
  });

  it("has no cross unless the time is optional", () => {
    render(<Page />);
    expect(screen.queryByRole("button", { name: "Clear Lunch from" })).not.toBeInTheDocument();
  });
});
