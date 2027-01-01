import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { QrRequestsCard } from "../../../components/tenants/QrRequestsCard";
import { ToastProvider } from "../../../components/ui/toast-context";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import { fakeApi } from "../../../test/fakeApi";
import { signInAs, signOut } from "../../../test/session";

/** 2026-12-20: a school's new attendance QR is made only when the super admin approves it. */

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  signOut();
  allApiSlices.forEach((api) => store.dispatch(api.util.resetApiState()));
});

describe("Schools > new attendance QR requests", () => {
  it("names the school that asked, and Approve answers it", async () => {
    signInAs("super_admin");
    let waiting = [{ id: "q1", schoolName: "Sunrise Public School", branchName: "Vijay Nagar", askedAt: "2026-12-20T05:00:00.000Z", askedBy: "Anita Verma" }];
    const calls = fakeApi({
      "GET /tenants/qr-requests": () => waiting,
      "POST /tenants/qr-requests/q1/approve": () => {
        waiting = [];
        return null;
      },
    });
    render(
      <Provider store={store}>
        <ToastProvider>
          <QrRequestsCard />
        </ToastProvider>
      </Provider>
    );
    expect(await screen.findByText("Sunrise Public School · Vijay Nagar")).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole("button", { name: "Approve" }));
    await userEvent.setup().click(await screen.findByRole("button", { name: /^Yes/ }));
    await waitFor(() => expect(screen.queryByText("New attendance QR requests")).not.toBeInTheDocument());
    expect(calls.filter((c) => c.method === "POST").map((c) => c.path)).toEqual(["/tenants/qr-requests/q1/approve"]);
  });
});
