import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { MemoryRouter, Route, Routes } from "react-router";
import { RenewalBanner } from "../../../components/layout/RenewalBanner";
import { RenewalDialog } from "../../../components/layout/RenewalDialog";
import { FreePeriodCard } from "../../../components/subscription/FreePeriodCard";
import { ToastProvider } from "../../../components/ui/toast-context";
import { allApiSlices } from "../../../redux/api/apiRoot";
import { sessionStarted } from "../../../redux/slices/authSlice";
import store from "../../../redux/store";
import { fakeApi, type Handler } from "../../../test/fakeApi";
import { signInAs, signOut } from "../../../test/session";
import { pdfAnswer, stubDownloads } from "../../../test/downloads";
import SubscriptionPage from "../Subscription";

const OVERVIEW = {
  students: 3,
  priceSet: true,
  rate: 12,
  monthly: 36,
  yearly: 389,
  yearlyDiscountPercent: 10,
  state: "free",
  plan: "free",
  freeFrom: "2026-12-05",
  freeTill: "2027-03-04",
  paidTill: null,
  running: null,
  upcoming: [] as object[],
  validTill: "2027-03-04",
  daysLeft: 89,
  next: { monthly: { from: "2027-03-05", to: "2027-04-04" }, yearly: { from: "2027-03-05", to: "2028-03-04" } },
  canPay: true,
  testMode: true,
  payments: [] as object[],
};

const show = (node: React.ReactNode, at = "/") =>
  render(
    <Provider store={store}>
      <ToastProvider>
        <MemoryRouter initialEntries={[at]}>{node}</MemoryRouter>
      </ToastProvider>
    </Provider>
  );

function open(over: object = {}, handlers: Record<string, Handler> = {}) {
  signInAs("school_admin");
  const calls = fakeApi({ "GET /subscription": () => ({ ...OVERVIEW, ...over }), ...handlers });
  show(<SubscriptionPage />);
  return { calls, user: userEvent.setup() };
}

afterEach(() => {
  cleanup();
  act(() => void signOut());
  for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
  vi.unstubAllGlobals();
});

describe("the school's Subscription page", () => {
  it("says what the subscription is, how it stands, and what is in it", async () => {
    open();
    expect(await screen.findByRole("heading", { name: "EduCentrex School ERP" })).toBeInTheDocument();
    expect(screen.getByText("Free period")).toBeInTheDocument();
    expect(screen.getByText("Free till 04 Mar 2027")).toBeInTheDocument();
    expect(screen.getByText("89 days left")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "What's included" })).toBeInTheDocument();
    for (const part of ["Students & admissions", "Attendance", "Fees", "Exams & results", "Transport"]) expect(screen.getByText(part)).toBeInTheDocument();
  });

  it("offers a month and a year, with the price and what the year saves", async () => {
    open();
    const monthly = (await screen.findByRole("heading", { name: "Monthly" })).closest("article")!;
    expect(within(monthly).getByText("₹36")).toBeInTheDocument();
    expect(within(monthly).getByText("3 students × ₹12")).toBeInTheDocument();
    expect(within(monthly).getByRole("button", { name: "Subscribe monthly" })).toBeEnabled();
    const yearly = screen.getByRole("heading", { name: "Yearly" }).closest("article")!;
    expect(within(yearly).getByText("₹389")).toBeInTheDocument();
    expect(within(yearly).getByText("Save ₹43 a year (10% off)")).toBeInTheDocument();
    expect(screen.queryByText("Current plan")).not.toBeInTheDocument();
  });

  it("marks the plan the school is on", async () => {
    open({ state: "paid", plan: "yearly", paidTill: "2028-03-09", validTill: "2028-03-09", running: { cycle: "yearly", from: "2027-03-10", to: "2028-03-09" } });
    const yearly = (await screen.findByRole("heading", { name: "Yearly" })).closest("article")!;
    expect(within(yearly).getByText("Current plan")).toBeInTheDocument();
    expect(within(yearly).getByRole("button", { name: "Renew yearly" })).toBeEnabled();
  });

  it("pays in two steps: the order, then the confirmation", async () => {
    const { calls, user } = open(
      {},
      {
        "POST /subscription/orders": () => ({ id: "o1", cycle: "monthly", students: 3, rate: 12, amount: 36, discountPercent: 0, from: "2027-03-05", to: "2027-04-04" }),
        "POST /subscription/orders/o1/confirm": () => ({ id: "o1", number: "SUB-1", cycle: "monthly", amount: 36, from: "2027-03-05", to: "2027-04-04" }),
      }
    );
    await user.click(await screen.findByRole("button", { name: "Subscribe monthly" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/no money is taken/i)).toBeInTheDocument();
    expect(calls.find((c) => c.path === "/subscription/orders")?.body).toEqual({ cycle: "monthly" });
    await user.click(within(dialog).getByRole("button", { name: "Pay ₹36" }));
    await waitFor(() => expect(calls.some((c) => c.path === "/subscription/orders/o1/confirm")).toBe(true));
    const done = await screen.findByRole("dialog", { name: "Subscription done" });
    expect(done).toHaveTextContent("Paid ₹36");
    await user.click(within(done).getByRole("button", { name: "OK" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("in the free time says so: since when, till when, and when a paid plan would start", async () => {
    open();
    const note = await screen.findByRole("note");
    expect(note).toHaveTextContent("You are in your free period now");
    expect(note).toHaveTextContent("It started on 05 Dec 2026 and is free till 04 Mar 2027.");
    expect(note).toHaveTextContent("If you subscribe now, the paid plan starts on 05 Mar 2027.");
  });

  it("says the same before paying and after it, with the days the paid plan will run", async () => {
    const { user } = open(
      {},
      {
        "POST /subscription/orders": () => ({ id: "o1", cycle: "monthly", students: 3, rate: 12, amount: 36, discountPercent: 0, from: "2027-03-05", to: "2027-04-04" }),
        "POST /subscription/orders/o1/confirm": () => ({ id: "o1", number: "SUB-1", cycle: "monthly", amount: 36, from: "2027-03-05", to: "2027-04-04" }),
      }
    );
    await user.click(await screen.findByRole("button", { name: "Subscribe monthly" }));
    const ask = await screen.findByRole("dialog", { name: "Confirm payment" });
    expect(within(ask).getByRole("note")).toHaveTextContent("free till 04 Mar 2027");
    expect(within(ask).getByRole("note")).toHaveTextContent("Your monthly plan starts on 05 Mar 2027 and runs till 04 Apr 2027.");
    await user.click(within(ask).getByRole("button", { name: "Pay ₹36" }));
    const done = await screen.findByRole("dialog", { name: "Subscription done" });
    expect(within(done).getByRole("note")).toHaveTextContent("It started on 05 Dec 2026 and is free till 04 Mar 2027.");
    expect(within(done).getByRole("note")).toHaveTextContent("Your monthly plan starts on 05 Mar 2027 and runs till 04 Apr 2027.");
  });

  it("a plan already taken in the free time is shown as starting later, not as running", async () => {
    open({ plan: "monthly", paidTill: "2027-04-04", validTill: "2027-04-04", upcoming: [{ cycle: "monthly", from: "2027-03-05", to: "2027-04-04" }] });
    expect(await screen.findByRole("note")).toHaveTextContent("Your monthly plan starts on 05 Mar 2027 and runs till 04 Apr 2027.");
    const monthly = screen.getByRole("heading", { name: "Monthly" }).closest("article")!;
    expect(within(monthly).getByText("Starts 05 Mar 2027")).toBeInTheDocument();
    expect(screen.queryByText("Current plan")).not.toBeInTheDocument();
  });

  it("a month and then a year taken in the free time: both are said, each with its days", async () => {
    open({
      plan: "yearly",
      paidTill: "2028-04-04",
      validTill: "2028-04-04",
      upcoming: [
        { cycle: "monthly", from: "2027-03-05", to: "2027-04-04" },
        { cycle: "yearly", from: "2027-04-05", to: "2028-04-04" },
      ],
    });
    const note = await screen.findByRole("note");
    expect(note).toHaveTextContent("Your monthly plan starts on 05 Mar 2027 and runs till 04 Apr 2027.");
    expect(note).toHaveTextContent("Your yearly plan starts on 05 Apr 2027 and runs till 04 Apr 2028.");
    expect(within(screen.getByRole("heading", { name: "Monthly" }).closest("article")!).getByText("Starts 05 Mar 2027")).toBeInTheDocument();
    expect(within(screen.getByRole("heading", { name: "Yearly" }).closest("article")!).getByText("Starts 05 Apr 2027")).toBeInTheDocument();
  });

  const MONTH_RUNNING = {
    state: "paid",
    plan: "monthly",
    paidTill: "2027-04-09",
    validTill: "2027-04-09",
    running: { cycle: "monthly", from: "2027-03-10", to: "2027-04-09" },
  };

  it("taking a year while a month runs: says the month goes on and the year starts after it", async () => {
    const { user } = open(MONTH_RUNNING, {
      "POST /subscription/orders": () => ({ id: "o1", cycle: "yearly", students: 3, rate: 12, amount: 389, discountPercent: 10, from: "2027-04-10", to: "2028-04-09" }),
    });
    await user.click(await screen.findByRole("button", { name: "Subscribe yearly" }));
    const note = within(await screen.findByRole("dialog", { name: "Confirm payment" })).getByRole("note");
    expect(note).toHaveTextContent("Your monthly plan goes on till 09 Apr 2027.");
    expect(note).toHaveTextContent("Your yearly plan starts on 10 Apr 2027 and runs till 09 Apr 2028.");
  });

  it("once taken: the month stays the current plan and the year is marked with its first day", async () => {
    open({ ...MONTH_RUNNING, plan: "yearly", paidTill: "2028-04-09", validTill: "2028-04-09", upcoming: [{ cycle: "yearly", from: "2027-04-10", to: "2028-04-09" }] });
    const note = await screen.findByRole("note");
    expect(note).toHaveTextContent("Your monthly plan goes on till 09 Apr 2027.");
    expect(note).toHaveTextContent("Your yearly plan starts on 10 Apr 2027 and runs till 09 Apr 2028.");
    expect(within(screen.getByRole("heading", { name: "Monthly" }).closest("article")!).getByText("Current plan")).toBeInTheDocument();
    expect(within(screen.getByRole("heading", { name: "Yearly" }).closest("article")!).getByText("Starts 10 Apr 2027")).toBeInTheDocument();
  });

  it("has no free period note once the free time is over", async () => {
    open({ state: "paid", plan: "monthly", paidTill: "2027-04-04", validTill: "2027-04-04", running: { cycle: "monthly", from: "2027-03-05", to: "2027-04-04" } });
    await screen.findByRole("heading", { name: "Monthly" });
    expect(screen.queryByRole("note")).not.toBeInTheDocument();
  });

  it("has nothing to pay before a price is set", async () => {
    open({ priceSet: false, rate: null, monthly: null, yearly: null });
    expect(await screen.findByText("The price is not set yet.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Subscribe monthly" })).not.toBeInTheDocument();
  });

  it("saves the receipt of a payment with one press", async () => {
    const downloads = stubDownloads();
    const { user } = open(
      { payments: [{ id: "p1", number: "SUB-20261205-ABC123", cycle: "yearly", students: 3, rate: 12, amount: 389, discountPercent: 10, status: "paid", gateway: "test", from: "2025-03-05", to: "2026-03-04", paidOn: "2026-12-05" }] },
      { "GET /accounts/papers/subscription-receipt/p1": pdfAnswer("Subscription-1.pdf") }
    );
    await user.click(await screen.findByRole("button", { name: "Download SUB-20261205-ABC123" }));
    await waitFor(() => expect(downloads.saved).toEqual(["Subscription-1.pdf"]));
  });

  it("lists the payments made", async () => {
    open({ payments: [{ id: "p1", number: "SUB-20261205-ABC123", cycle: "yearly", students: 3, rate: 12, amount: 389, discountPercent: 10, status: "paid", gateway: "test", from: "2025-03-05", to: "2026-03-04", paidOn: "2026-12-05" }] });
    expect(await screen.findByText("SUB-20261205-ABC123")).toBeInTheDocument();
    expect(screen.getByText("05 Mar 2025 to 04 Mar 2026")).toBeInTheDocument();
  });
});

const signIn = (subscription?: object, role = "school_admin") =>
  store.dispatch(
    sessionStarted({
      user: { id: "u1", name: "Asha Verma", email: "asha@school.example", username: null, role, tenantId: "t1", emailVerifiedAt: null },
      tenant: { id: "t1", name: "Sunrise", approvalStatus: "approved", isActive: true, ...(subscription ? { subscription } : {}) },
    } as never)
  );

const FREE = { state: "free", plan: "free", validTill: "2027-03-04", daysLeft: 89, warn: false };
const ENDING = { ...FREE, daysLeft: 6, warn: true };
const OVER = { state: "due", plan: "monthly", validTill: "2027-03-04", daysLeft: -6, warn: true };

describe("the school's dashboard", () => {
  it("shows the free time the school was given", () => {
    signIn(FREE);
    show(<FreePeriodCard />);
    expect(screen.getByText("Free till 04 Mar 2027")).toBeInTheDocument();
    expect(screen.getByText("89 days left")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View subscription" })).toHaveAttribute("href", "/subscription");
  });

  it("says nothing once the school pays, in the last week (the warning has it), or to anyone but the administrator", () => {
    for (const [subscription, role] of [[{ ...FREE, state: "paid", plan: "monthly" }, "school_admin"], [ENDING, "school_admin"], [FREE, "principal"], [undefined, "school_admin"]] as const) {
      signIn(subscription, role);
      const { container } = show(<FreePeriodCard />);
      expect(container.textContent).toBe("");
      cleanup();
    }
  });
});

describe("the warning when the administrator comes in", () => {
  const app = (at = "/dashboard") =>
    show(
      <>
        <RenewalDialog />
        <Routes>
          <Route path="/subscription" element={<p>The subscription page</p>} />
          <Route path="*" element={<p>Another page</p>} />
        </Routes>
      </>,
      at
    );

  it("opens a window that leads to paying", async () => {
    signIn(ENDING);
    app();
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Your free period ends on 04 Mar 2027 (6 days left).")).toBeInTheDocument();
    await userEvent.setup().click(within(dialog).getByRole("button", { name: "Pay now" }));
    expect(await screen.findByText("The subscription page")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("can be left for later, and stays away until they come in again", async () => {
    signIn(OVER);
    app();
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Your monthly subscription ended on 04 Mar 2027.")).toBeInTheDocument();
    await userEvent.setup().click(within(dialog).getByRole("button", { name: "Later" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("does not open without a warning, on the subscription page, or for others", () => {
    for (const [subscription, role, at] of [[FREE, "school_admin", "/dashboard"], [ENDING, "school_admin", "/subscription"], [ENDING, "principal", "/dashboard"]] as const) {
      signIn(subscription, role);
      app(at);
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      cleanup();
    }
  });

  it("has a bar across the app as well", () => {
    signIn(ENDING);
    show(<RenewalBanner />);
    expect(screen.getByText("Your free period ends on 04 Mar 2027 (6 days left).")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Pay now" })).toHaveAttribute("href", "/subscription");
    cleanup();
    signIn(FREE);
    show(<RenewalBanner />);
    expect(screen.queryByRole("link", { name: "Pay now" })).not.toBeInTheDocument();
  });
});
