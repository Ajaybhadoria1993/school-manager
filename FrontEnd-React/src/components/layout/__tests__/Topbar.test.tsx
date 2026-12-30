import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router";
import { ToastProvider } from "../../ui/toast-context";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import { sessionStarted, signedOut } from "../../../redux/slices/authSlice";
import { mediumChanged } from "../../../redux/slices/mediumSlice";
import { yearViewChanged } from "../../../redux/slices/yearViewSlice";
import type { SessionSubscription } from "../../../types";
import { fakeApi } from "../../../test/fakeApi";
import { clearTokens, setTokens } from "../../../utils/auth";
import { AppThemeProvider } from "../../../theme/AppThemeProvider";
import { Topbar } from "../Topbar";

/**
 * The bar above every page, in the look of Infinity Medisetu's: the page name at the left; at the right the New button, the time and date,
 * the medium, the bell and the account.
 */

function openBar(props: { kicker?: string } = {}, photo: string | null = null, subscription?: SessionSubscription, role = "school_admin", mediums = ["English Medium", "Hindi Medium"]) {
  setTokens("token-1", "refresh-1");
  store.dispatch(
    sessionStarted({
      user: { id: "u1", name: "Asha Verma", email: "asha@sunrise.example", username: null, role, tenantId: "t1", emailVerifiedAt: null },
      tenant: {
        id: "t1",
        name: "Sunrise Public School",
        approvalStatus: "approved",
        isActive: true,
        subscription,
        mediums: mediums.map((label, i) => ({ id: `t${i + 1}`, label })),
      },
    } as never)
  );
  fakeApi({ "GET /notifications": () => ({ items: [], unread: 0, hasMore: false }), "GET /academics/academic-years": () => [], "GET /profile/photo": () => ({ photo }) });
  return render(
    <Provider store={store}>
      <AppThemeProvider>
        <ToastProvider>
          <MemoryRouter>
            <Topbar title="Students" onMenuClick={() => {}} {...props} />
          </MemoryRouter>
        </ToastProvider>
      </AppThemeProvider>
    </Provider>
  );
}

beforeEach(() => {
  sessionStorage.clear();
  store.dispatch(mediumChanged(null));
  store.dispatch(yearViewChanged(null));
  for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
});
afterEach(() => {
  cleanup();
  store.dispatch(signedOut());
  vi.unstubAllGlobals();
  clearTokens();
});

const before = (a: Element, b: Element) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

describe("the top bar", () => {
  it("shows the person's photo on the account button, and their initials when they have none", async () => {
    openBar({}, "data:image/png;base64,aGk=");
    const account = screen.getByRole("button", { name: "Account menu" });
    await waitFor(() => expect(account.querySelector("img")).toHaveAttribute("src", "data:image/png;base64,aGk="));
    cleanup();
    for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
    openBar();
    expect(screen.getByRole("button", { name: "Account menu" })).toHaveTextContent("AV");
    expect(screen.getByRole("button", { name: "Account menu" }).querySelector("img")).toBeNull();
  });

  it("has the help guide in the account menu, opening in a new tab so that nothing typed here is lost", () => {
    openBar({}, null, undefined, "teacher");
    fireEvent.click(screen.getByRole("button", { name: "Account menu" }));
    const help = screen.getByRole("menuitem", { name: "Help guide" });
    expect(help).toHaveAttribute("href", "https://docs.educentrex.in");
    expect(help).toHaveAttribute("target", "_blank");
  });

  it("names the school and the page at the left", async () => {
    openBar();
    expect(await screen.findByText("Sunrise Public School")).toBeInTheDocument();
    expect(screen.getByText("Students")).toBeInTheDocument();
  });

  it("shows a kind of page (People, Daily register...) with the page's name, and the school's name stays (2026-12-30)", async () => {
    openBar({ kicker: "People" });
    expect(await screen.findByText("People")).toBeInTheDocument();
    expect(screen.getByText("Students")).toBeInTheDocument();
    expect(screen.getByText("Sunrise Public School")).toBeInTheDocument();
  });

  it("has, at the right and in this order: New, the time and date, the bell, the account", async () => {
    const { container } = openBar({}, null, undefined, "school_admin", []);
    const add = await screen.findByRole("button", { name: "New" });
    const clock = container.querySelector("time")!;
    const bell = await screen.findByRole("button", { name: /^Notifications/ });
    const account = screen.getByRole("button", { name: "Account menu" });
    expect(clock.textContent).toMatch(/\d{1,2}:\d{2} (AM|PM)/);
    // The date is under the time, once.
    expect(clock.textContent!.match(/\b20\d\d\b/g)).toHaveLength(1);
    expect(before(add, clock)).toBe(true);
    expect(before(clock, bell)).toBe(true);
    expect(before(bell, account)).toBe(true);
  });

  it("with a medium to switch has neither New nor the clock (2026-12-30)", async () => {
    const { container } = openBar();
    const medium = await screen.findByRole("button", { name: "Medium" });
    expect(before(medium, await screen.findByRole("button", { name: /^Notifications/ }))).toBe(true);
    expect(screen.queryByRole("button", { name: "New" })).not.toBeInTheDocument();
    expect(container.querySelector("time")).toBeNull();
  });
});

describe("the school's plan in the account menu", () => {
  const sub = (change: Partial<SessionSubscription>): SessionSubscription => ({ state: "free", plan: "free", validTill: "2027-03-04", daysLeft: 80, warn: false, ...change });
  const openMenu = (subscription?: SessionSubscription, role?: string) => {
    openBar({}, null, subscription, role);
    const button = screen.getByRole("button", { name: "Account menu" });
    fireEvent.click(button);
    return { button, menu: screen.getByRole("menu", { name: "Account options" }) };
  };
  const card = (menu: HTMLElement) => within(menu).getByRole("group", { name: "Your plan" });

  it("a new school: Free tier, how long it is free, and the way to the subscription page", () => {
    const { button, menu } = openMenu(sub({}));
    expect(card(menu)).toHaveTextContent("Free tier");
    expect(card(menu)).toHaveTextContent("Asha Verma");
    expect(card(menu)).toHaveTextContent("Free till 04 Mar 2027");
    expect(within(card(menu)).getByRole("menuitem", { name: "Manage" })).toHaveAttribute("href", "/subscription");
    expect(card(menu)).toHaveAttribute("data-plan", "free");
    expect(button.querySelector("[data-plan]")).toHaveAttribute("data-plan", "free");
  });

  it("a school that pays: the plan's name and the day it is valid until, in another colour", () => {
    for (const plan of ["monthly", "yearly"] as const) {
      const { button, menu } = openMenu(sub({ state: "paid", plan }));
      expect(card(menu)).toHaveTextContent(plan === "monthly" ? "Monthly plan" : "Yearly plan");
      expect(card(menu)).toHaveTextContent("Valid until 04 Mar 2027");
      expect(card(menu)).toHaveAttribute("data-plan", "paid");
      expect(button.querySelector("[data-plan]")).toHaveAttribute("data-plan", "paid");
      cleanup();
    }
  });

  it("a year booked behind a running month: still the monthly plan, and the day the year starts", () => {
    const { menu } = openMenu(sub({ state: "paid", plan: "yearly", validTill: "2028-04-09", change: { running: "monthly", next: "yearly", on: "2027-04-10" } }));
    expect(card(menu)).toHaveTextContent("Monthly plan");
    expect(card(menu)).toHaveTextContent("Yearly from 10 Apr 2027");
  });

  it("nothing covers the school any more: Payment due and the day it ended", () => {
    const { menu } = openMenu(sub({ state: "due", plan: "monthly", daysLeft: -3, warn: true }));
    expect(card(menu)).toHaveTextContent("Payment due");
    expect(card(menu)).toHaveTextContent("Ended on 04 Mar 2027");
    expect(card(menu)).toHaveAttribute("data-plan", "due");
  });

  it("no plan card for those who are not told about the subscription", () => {
    const { button, menu } = openMenu(undefined, "teacher");
    expect(within(menu).queryByRole("group", { name: "Your plan" })).not.toBeInTheDocument();
    expect(button.querySelector("[data-plan]")).toBeNull();
    expect(menu).toHaveTextContent("asha@sunrise.example");
  });
});

describe("The account menu: Settings, with the school's details inside it (2026-12-20)", () => {
  const items = async (role: string) => {
    openBar({}, null, undefined, role);
    fireEvent.click(screen.getByRole("button", { name: "Account menu" }));
    return within(screen.getByRole("menu", { name: "Account options" })).getAllByRole("menuitem").map((i) => i.textContent);
  };

  it.each(["school_admin", "teacher"])("%s has Settings and no School Details row of its own", async (role) => {
    const list = await items(role);
    expect(list).toContain("Settings");
    expect(list).not.toContain("School Details");
  });
});
