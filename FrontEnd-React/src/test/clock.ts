import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { readClock } from "../utils/clock";

/**
 * Tests for the time box: an Hour dropdown, a Minute dropdown and an AM / PM switch in one group (`TimeBox`). `box` is that group, found by the
 * box's label (`getByLabelText("Primary: school starts")`) or `getByRole("group", { name })`; `clock` is the time a test means ("07:50", "2:20 pm").
 */
const pad = (n: number) => String(n).padStart(2, "0");

/** What the box says: "8:30 AM" ("" when no time is set). */
export function clockOf(box: HTMLElement): string {
  const part = (name: string) => within(box).getByRole("button", { name: new RegExp(`${name}`) }).textContent?.trim() ?? "";
  const hour = part("hour");
  const minute = part("minute");
  const half = within(box).queryByRole("button", { name: /(AM|PM)$/, pressed: true });
  if (!/^\d+$/.test(hour) || !/^\d+$/.test(minute) || !half) return "";
  return `${Number(hour)}:${minute} ${half.textContent}`;
}

/** Sets the box to `clock` with the three picks a person makes (hour, minute, AM / PM). */
export async function setClock(target: HTMLElement | Promise<HTMLElement>, clock: string) {
  const box = await target;
  const read = readClock(clock);
  if (!read) throw new Error(`Not a time: ${clock}`);
  const user = userEvent.setup();
  const [h, m] = read.split(":").map(Number);
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  const choose = async (part: "hour" | "minute", label: string) => {
    await user.click(within(box).getByRole("button", { name: new RegExp(part) }));
    await user.click(await screen.findByRole("option", { name: label }));
  };
  // A part that already says it is left alone (one change less, as a person would do).
  const now = /^(\d+):(\d+) (AM|PM)$/.exec(clockOf(box));
  if (!now || Number(now[1]) !== hour12) await choose("hour", pad(hour12));
  if (!now || Number(now[2]) !== m) await choose("minute", pad(m));
  if (!now || now[3] !== (h >= 12 ? "PM" : "AM")) await user.click(within(box).getByRole("button", { name: h >= 12 ? /PM$/ : /AM$/ }));
}
