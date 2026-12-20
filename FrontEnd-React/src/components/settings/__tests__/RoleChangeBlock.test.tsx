import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { ToastProvider } from "../../ui/toast-context";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import { fakeApi, type Handler } from "../../../test/fakeApi";
import { RoleChangeBlock } from "../RoleChangeBlock";

/** The admin's own post (2026-12-20): not edited here; a request goes to EduCentrex. */
function open(handlers: Record<string, Handler>) {
  const calls = fakeApi(handlers);
  render(
    <Provider store={store}>
      <ToastProvider>
        <RoleChangeBlock />
      </ToastProvider>
    </Provider>
  );
  return { calls, user: userEvent.setup() };
}

afterEach(() => {
  cleanup();
  for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
  vi.unstubAllGlobals();
});

const request = (status: string, note: string | null = null) => ({ id: "r1", from: "Principal", to: "Director", reason: "Board decision", status, note, createdAt: "2026-12-20T10:00:00.000Z", decidedAt: null });

describe("Your role in the school", () => {
  it("sends a request only with a role, a reason and the tick", async () => {
    let sent = false;
    const { calls, user } = open({
      "GET /role-change": () => ({ current: "Principal", request: sent ? request("pending") : null }),
      "POST /role-change": () => {
        sent = true;
        return request("pending");
      },
    });
    expect(await screen.findByText("Principal")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Change role" }));
    const ask = await screen.findByRole("dialog", { name: "Change your role" });
    const send = within(ask).getByRole("button", { name: "Send request" });
    expect(send).toBeDisabled();

    await user.click(within(ask).getByRole("button", { name: /New role/ }));
    await user.click(await screen.findByRole("option", { name: "Director" }));
    expect(screen.queryByRole("option", { name: "Principal" })).not.toBeInTheDocument();
    await user.type(within(ask).getByLabelText("Reason"), "Board decision");
    expect(send).toBeDisabled();
    await user.click(within(ask).getByRole("checkbox", { name: "Yes, send this request" }));
    await user.click(send);

    expect(await screen.findByText(/Change to Director is waiting/)).toBeInTheDocument();
    expect(calls.find((c) => c.method === "POST")?.body).toEqual({ role: "Director", reason: "Board decision" });
  });

  it("can take a waiting request back", async () => {
    let waiting = true;
    const { calls, user } = open({
      "GET /role-change": () => ({ current: "Principal", request: waiting ? request("pending") : null }),
      "DELETE /role-change": () => {
        waiting = false;
        return {};
      },
    });
    await user.click(await screen.findByRole("button", { name: "Cancel request" }));
    expect(await screen.findByRole("button", { name: "Change role" })).toBeInTheDocument();
    expect(calls.some((c) => c.method === "DELETE")).toBe(true);
  });

  it("shows why a request was not approved", async () => {
    open({ "GET /role-change": () => ({ current: "Principal", request: request("rejected", "Send the papers first") }) });
    expect(await screen.findByText(/Not approved: Send the papers first/)).toBeInTheDocument();
  });
});
