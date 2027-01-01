import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router";
import { ToastProvider } from "../../../components/ui/toast-context";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import type { ChangeRequest, UserRole } from "../../../types";
import { fakeApi, type Handler } from "../../../test/fakeApi";
import { signInAs, signOut } from "../../../test/session";
import RequestsPage from "../RequestsPage";

/** The admin's Requests (2026-12-08, docs/requests.md): what someone gave once and asks to change, the newest on top, with Accept and Decline. */

const request = (over: Partial<ChangeRequest>): ChangeRequest => ({
  id: "r1",
  kind: "student_document",
  targetId: "s1",
  part: "aadhaarCard",
  title: "Student's Aadhaar card of Asha Verma",
  detail: "Student · Class 5 · Adm. no. ADM-1",
  reason: "Uploaded the wrong page",
  status: "pending",
  requestedBy: { id: "u2", name: "Rita Das", role: "receptionist" },
  decidedBy: null,
  decidedAt: null,
  note: null,
  usedAt: null,
  createdAt: "2026-12-08T05:00:00.000Z",
  ...over,
});

function openPage(handlers: Record<string, Handler>, role: UserRole = "school_admin", extra: object = {}) {
  signInAs(role, undefined, extra);
  const calls = fakeApi(handlers);
  render(
    <Provider store={store}>
      <ToastProvider>
        <MemoryRouter>
          <RequestsPage />
        </MemoryRouter>
      </ToastProvider>
    </Provider>
  );
  return { calls, user: userEvent.setup() };
}

afterEach(() => {
  cleanup();
  for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
  signOut();
  vi.unstubAllGlobals();
});

describe("the admin's Requests", () => {
  it("lists what waits with who asked, why and what it is about, newest first", async () => {
    openPage({
      "GET /requests": (_b, q) =>
        q.get("status") === "pending"
          ? { items: [request({ id: "r2", kind: "marks", title: "Marks of Kabir Rao in Half-Yearly, Maths", requestedBy: { id: "u3", name: "Meena Singh", role: "teacher" } }), request({})], pending: 2 }
          : { items: [], pending: 2 },
    });
    const list = await screen.findByRole("list", { name: "Requests" });
    const rows = within(list).getAllByRole("listitem");
    expect(rows[0]).toHaveTextContent("Marks of Kabir Rao in Half-Yearly, Maths");
    expect(rows[0]).toHaveTextContent("Meena Singh (Teacher)");
    expect(rows[1]).toHaveTextContent("Student's Aadhaar card of Asha Verma");
    expect(rows[1]).toHaveTextContent("Reason: Uploaded the wrong page");
    expect(rows[1]).toHaveTextContent("Rita Das (Receptionist)");
    expect(screen.getByRole("tab", { name: /Waiting/ })).toHaveTextContent("2");
  });

  it("accepts or declines one with a press", async () => {
    const { calls, user } = openPage({
      "GET /requests": () => ({ items: [request({})], pending: 1 }),
      "POST /requests/r1/decide": (body) => request({ status: (body as { approve: boolean }).approve ? "approved" : "declined" }),
    });
    await user.click(await screen.findByRole("button", { name: "Accept Student's Aadhaar card of Asha Verma" }));
    await user.click(await screen.findByRole("button", { name: /^Yes/ }));
    await waitFor(() => expect(calls.some((c) => c.method === "POST")).toBe(true));
    expect(calls.find((c) => c.method === "POST")).toMatchObject({ path: "/requests/r1/decide", body: { approve: true } });
  });

  it("is not for a principal the admin has not allowed", async () => {
    const { calls } = openPage({}, "principal");
    expect(await screen.findByText("Only the school admin answers requests.")).toBeInTheDocument();
    expect(calls).toHaveLength(0);
  });

  it("is for a principal the admin allowed", async () => {
    openPage({ "GET /requests": () => ({ items: [], pending: 0 }) }, "principal", { decidesRequests: true });
    expect(await screen.findByText("No request is waiting")).toBeInTheDocument();
  });
});
