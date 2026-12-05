import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router";
import { ToastProvider } from "../../../components/ui/toast-context";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import { fakeApi, type Handler } from "../../../test/fakeApi";
import { signInAs, signOut } from "../../../test/session";
import PlansPage from "../Plans";

/** Nothing on the Plan page changes in place (2026-12-05): a button opens a window, and the change is asked about once more before it is saved. */

const SCHOOL = { id: "s1", name: "Sunrise Public School", students: 600, rate: 12, monthly: 7200, state: "free", freeTill: "2027-03-04", paidTill: null, validTill: "2027-03-04" };
const PRICE = { slabs: [{ upTo: 500, rate: 15 }, { upTo: null, rate: 12 }], yearlyDiscountPercent: 0, freeMonths: 3 };

function open(pricing: object = PRICE, handlers: Record<string, Handler> = {}) {
  signInAs("super_admin");
  const calls = fakeApi({
    "GET /plans": () => pricing,
    "GET /plans/schools": () => ({ items: [SCHOOL] }),
    "PUT /plans": (body) => body,
    ...handlers,
  });
  render(
    <Provider store={store}>
      <ToastProvider>
        <MemoryRouter>
          <PlansPage />
        </MemoryRouter>
      </ToastProvider>
    </Provider>
  );
  const saves = () => calls.filter((c) => c.method === "PUT");
  return { calls, saves, user: userEvent.setup() };
}

const dialog = () => screen.findByRole("dialog");
const press = (user: ReturnType<typeof userEvent.setup>, within_: HTMLElement, name: string) => user.click(within(within_).getByRole("button", { name }));
async function retype(user: ReturnType<typeof userEvent.setup>, label: string, value: string) {
  const box = screen.getByLabelText(label);
  await user.clear(box);
  await user.type(box, value);
}

afterEach(() => {
  cleanup();
  act(() => void signOut());
  for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
  vi.unstubAllGlobals();
});

describe("the super admin's Plan page", () => {
  it("only shows the price, the discount and the free months: no box to type in", async () => {
    open();
    expect(await screen.findByText("1 to 500 students")).toBeInTheDocument();
    expect(screen.getByText("501 students and above")).toBeInTheDocument();
    expect(screen.getByText("₹15")).toBeInTheDocument();
    expect(screen.getByText("0%")).toBeInTheDocument();
    expect(screen.getByText("3 months")).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("sets the price in a window, and saves only after a yes", async () => {
    const { saves, user } = open({ slabs: [], yearlyDiscountPercent: 0, freeMonths: 3 });
    expect(await screen.findByText("Price not set")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Change price" }));
    const box = await dialog();
    await retype(user, "Slab 1 price per student", "15");
    await press(user, box, "Add slab");
    await retype(user, "Slab 1 up to", "500");
    await retype(user, "Slab 2 price per student", "12");
    await press(user, box, "Continue");
    expect(within(box).getByText("Change the price?")).toBeInTheDocument();
    expect(saves()).toHaveLength(0);
    await press(user, box, "Yes, change");
    await waitFor(() => expect(saves()[0]?.body).toEqual(PRICE));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("asks before a slab is removed: the bin removes nothing by itself", async () => {
    const { saves, user } = open();
    await user.click(await screen.findByRole("button", { name: "Change price" }));
    await screen.findByLabelText("Slab 2 price per student");
    await user.click(screen.getByRole("button", { name: "Remove slab 2" }));
    let asked = await screen.findByRole("dialog", { name: "Remove slab" });
    expect(within(asked).getByText("Are you sure you want to remove this slab?")).toBeInTheDocument();
    expect(within(asked).getByText("501 students and above: ₹12")).toBeInTheDocument();
    await press(user, asked, "Cancel");
    expect(screen.getByLabelText("Slab 2 price per student")).toHaveValue("12");

    await user.click(screen.getByRole("button", { name: "Remove slab 2" }));
    asked = await screen.findByRole("dialog", { name: "Remove slab" });
    await press(user, asked, "Yes, remove");
    await waitFor(() => expect(screen.queryByLabelText("Slab 2 price per student")).not.toBeInTheDocument());
    // Still nothing saved: that takes Continue and a yes, as for every change.
    expect(screen.getByLabelText("Slab 1 price per student")).toBeInTheDocument();
    expect(saves()).toHaveLength(0);
  });

  it("goes on to the question only with a change that can be saved", async () => {
    const { saves, user } = open();
    await user.click(await screen.findByRole("button", { name: "Change price" }));
    const box = await dialog();
    expect(within(box).getByRole("button", { name: "Continue" })).toBeDisabled();
    await user.clear(screen.getByLabelText("Slab 1 up to"));
    await press(user, box, "Continue");
    expect(within(box).getByText("Say how many students this slab goes up to")).toBeInTheDocument();
    expect(within(box).queryByText("Change the price?")).not.toBeInTheDocument();
    expect(saves()).toHaveLength(0);
  });

  it("changes the free months the same way, and Cancel changes nothing", async () => {
    const { saves, user } = open();
    await user.click(await screen.findByRole("button", { name: "Change free months" }));
    let box = await dialog();
    await retype(user, "Free months for new schools", "6");
    await press(user, box, "Continue");
    expect(within(box).getByText("3 months")).toBeInTheDocument();
    expect(within(box).getByText("6 months")).toBeInTheDocument();
    await press(user, box, "Back");
    await press(user, box, "Cancel");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(saves()).toHaveLength(0);

    await user.click(screen.getByRole("button", { name: "Change free months" }));
    box = await dialog();
    await retype(user, "Free months for new schools", "6");
    await press(user, box, "Continue");
    await press(user, box, "Yes, change");
    await waitFor(() => expect(saves()[0]?.body).toEqual({ ...PRICE, freeMonths: 6 }));
  });

  it("changes the yearly discount the same way, and says what the server refused", async () => {
    const { user } = open(PRICE, {
      "PUT /plans": () => new Response(JSON.stringify({ success: false, message: "Invalid request data", code: "VALIDATION_ERROR", details: [{ path: "yearlyDiscountPercent", message: "Up to 90%" }] }), { status: 400, headers: { "Content-Type": "application/json" } }),
    });
    await user.click(await screen.findByRole("button", { name: "Change yearly discount" }));
    const box = await dialog();
    await retype(user, "Yearly discount (%)", "10");
    await press(user, box, "Continue");
    await press(user, box, "Yes, change");
    expect(await within(box).findByText("Up to 90%")).toBeInTheDocument();
  });

  it("lists the schools with their charge, and asks before changing a school's free time", async () => {
    const { calls, user } = open(PRICE, { "PUT /plans/schools/s1/free-till": () => ({}) });
    const row = (await screen.findByText("Sunrise Public School")).closest("tr")!;
    expect(within(row).getByText("600")).toBeInTheDocument();
    expect(within(row).getByText("₹7,200")).toBeInTheDocument();
    expect(within(row).getByText("Free")).toBeInTheDocument();
    await user.click(within(row).getByRole("button", { name: "Change free time of Sunrise Public School" }));
    const box = await dialog();
    expect(within(box).getByRole("button", { name: "Continue" })).toBeDisabled();
    await user.click(within(box).getAllByRole("spinbutton")[0]);
    await user.keyboard("30062027");
    await press(user, box, "Continue");
    expect(within(box).getByText("04 Mar 2027")).toBeInTheDocument();
    expect(within(box).getByText("30 Jun 2027")).toBeInTheDocument();
    expect(calls.some((c) => c.method === "PUT")).toBe(false);
    await press(user, box, "Yes, change");
    await waitFor(() => expect(calls.find((c) => c.path === "/plans/schools/s1/free-till")?.body).toEqual({ freeTill: "2027-06-30" }));
  });
});
