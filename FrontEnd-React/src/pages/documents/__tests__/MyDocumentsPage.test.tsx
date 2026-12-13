import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { RouterProvider, createMemoryRouter } from "react-router";
import { ToastProvider } from "../../../components/ui/toast-context";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import { fakeApi, type Handler } from "../../../test/fakeApi";
import { signInAs, signOut } from "../../../test/session";
import type { PersonDocument, UserRole } from "../../../types";
import MyDocumentsPage from "../MyDocumentsPage";

/**
 * "Teacher aur staff login karein to unhe Documents dikhe, wahan se upload bhi kar sakein" (2026-12-05).
 */

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  signOut();
  allApiSlices.forEach((api) => store.dispatch(api.util.resetApiState()));
});

const FILE = { name: "PAN card Asha Rao.pdf", size: 4000, contentType: "application/pdf", uploadedAt: "2026-12-05T04:00:00.000Z" };
const docs = (panIn: boolean, extra: PersonDocument[] = []): { documents: PersonDocument[]; requestTarget: string } => ({
  documents: [{ key: "aadhaarCard", label: "Aadhaar card", file: null }, { key: "panCard", label: "PAN card", file: panIn ? FILE : null }, ...extra],
  requestTarget: "t1",
});

function open(handlers: Record<string, Handler>, role: UserRole = "receptionist") {
  signInAs(role);
  const calls = fakeApi(handlers);
  render(
    <Provider store={store}>
      <ToastProvider>
        <RouterProvider router={createMemoryRouter([{ path: "/", element: <MyDocumentsPage /> }])} />
      </ToastProvider>
    </Provider>
  );
  return { calls, user: userEvent.setup() };
}

describe("my documents", () => {
  it("shows what is given and what is not, and uploads one after Are you sure; then it is locked (2026-12-08): Request, nothing removed", async () => {
    let panIn = false;
    const { calls, user } = open({ "GET /profile/documents": () => docs(panIn), "PUT /profile/documents/panCard": () => docs((panIn = true)), "GET /requests/mine": () => ({ items: [] }) });
    const list = await screen.findByRole("list", { name: "Documents" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(2);
    expect(screen.getByText("0 of 2 uploaded")).toBeInTheDocument();
    await user.upload(screen.getByLabelText("Choose a file for PAN card"), new File(["%PDF-1.4"], "pan.pdf", { type: "application/pdf" }));
    const ask = await screen.findByRole("dialog", { name: "Are you sure?" });
    expect(calls.some((c) => c.method === "PUT")).toBe(false);
    await user.click(within(ask).getByRole("button", { name: "Yes, upload" }));
    expect(await within(list).findByRole("button", { name: "Download PAN card" })).toBeInTheDocument();
    expect(await within(list).findByRole("button", { name: "Request to change PAN card" })).toBeInTheDocument();
    expect(within(list).queryByRole("button", { name: "Upload PAN card again" })).toBeNull();
    // The back side is optional and can still be given.
    expect(within(list).getByLabelText("Choose a file for PAN card (back side)")).toBeInTheDocument();
    expect(within(list).queryByRole("button", { name: /^Remove/ })).toBeNull();
    expect(screen.getByText("1 of 2 uploaded")).toBeInTheDocument();
    expect(calls.filter((c) => c.method === "PUT").map((c) => c.path)).toEqual(["/profile/documents/panCard"]);
    // Someone who does not teach has no resume.
    expect(calls.some((c) => c.path === "/profile/resume")).toBe(false);
  });

  it("a teacher has the resume there too", async () => {
    open({ "GET /profile/documents": () => docs(false, [{ key: "bed", label: "B.Ed / D.El.Ed certificate", file: null }]), "GET /profile/resume": () => ({ resume: null }) }, "teacher");
    expect(await screen.findByRole("region", { name: "Resume" })).toBeInTheDocument();
  });

  it("says why when there is nothing to show", async () => {
    open({
      "GET /profile/documents": () => new Response(JSON.stringify({ success: false, code: "PERSON_NOT_FOUND", message: "Only a teacher or a staff member has documents" }), { status: 404, headers: { "Content-Type": "application/json" } }),
    });
    expect(await screen.findByText("Only a teacher or a staff member has documents")).toBeInTheDocument();
  });
});
