import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { RouterProvider, createMemoryRouter } from "react-router";
import { ToastProvider } from "../../../components/ui/toast-context";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import { fakeApi, type Handler } from "../../../test/fakeApi";
import { ACCOUNT } from "../../../test/feeAccounts";
import { signInAs, signOut } from "../../../test/session";
import type { ChildDetail } from "../../../types";
import ChildPage from "../ChildPage";

/** A parent reads their child's fees and prints a receipt, when the school allowed it (Permissions, child.fees). */
const CHILD = {
  id: "s1",
  name: "Ravi Kumar",
  firstName: "Ravi",
  lastName: "Kumar",
  admissionNumber: "ADM-2026-0001",
  gender: "Male",
  dateOfBirth: "2016-05-14",
  admissionDate: "2026-04-05",
  bloodGroup: null,
  category: null,
  place: { className: "Class 5", sectionName: null, rollNumber: 3, label: "Class 5" },
  classTeacher: null,
  address: { line1: "12 MG Road", line2: null, city: "Bhopal", state: "Madhya Pradesh", pincode: "462001" },
  previousSchool: null,
  records: {},
  guardians: [],
} as unknown as ChildDetail;

let print: ReturnType<typeof vi.fn>;
beforeEach(() => {
  print = vi.fn();
  window.print = print as unknown as typeof window.print;
});
afterEach(() => {
  cleanup();
  signOut();
  vi.unstubAllGlobals();
  for (const slice of allApiSlices) store.dispatch(slice.util.resetApiState());
});

function openPage(permissions: string[], extra: Record<string, Handler> = {}) {
  signInAs("parent", permissions);
  const calls = fakeApi({ "GET /parent/children/s1": () => CHILD, "GET /parent/children/s1/fees": () => ACCOUNT, ...extra });
  const router = createMemoryRouter([{ path: "/my-children/:id", element: <ChildPage /> }], { initialEntries: ["/my-children/s1"] });
  render(
    <Provider store={store}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </Provider>
  );
  return { calls, user: userEvent.setup() };
}

describe("the child's fees", () => {
  it("shows what is to be paid and each fee, and a receipt to print", async () => {
    const { user } = openPage(["child.fees"]);
    const section = within(await screen.findByRole("region", { name: "Fees" }));
    await waitFor(() => expect(section.getByText("To pay now")).toBeInTheDocument());
    expect(section.getByText("To pay now").parentElement).toHaveTextContent("₹10,000");
    expect(section.getByRole("list", { name: "Fees to pay" })).toHaveTextContent(/Instalment 1 of 2.*Due 10 Apr 2026.*₹10,000.*Late/);
    await user.click(section.getByRole("button", { name: "Receipt 2026-2027/0001" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Receipt 2026-2027/0001" }));
    expect(dialog.getByRole("region", { name: "Receipt 2026-2027/0001" })).toHaveTextContent(/Sunrise Public School.*Rupees Five Thousand Only/);
    await user.click(dialog.getByRole("button", { name: "Print" }));
    await waitFor(() => expect(print).toHaveBeenCalled());
  });

  it("says there are no fees yet", async () => {
    openPage(["child.fees"], { "GET /parent/children/s1/fees": () => new Response(JSON.stringify({ success: false, message: "This student has no fees for that year" }), { status: 404, headers: { "Content-Type": "application/json" } }) });
    expect(await screen.findByText("No fees yet")).toBeInTheDocument();
  });

  it("is not shown, nor asked for, when the school has not allowed it", async () => {
    const { calls } = openPage([]);
    await screen.findByRole("heading", { name: "Ravi Kumar" });
    expect(screen.queryByRole("region", { name: "Fees" })).not.toBeInTheDocument();
    expect(calls.some((c) => c.path.endsWith("/fees"))).toBe(false);
  });
});
