import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { RouterProvider, createMemoryRouter } from "react-router";
import { ToastProvider } from "../../../components/ui/toast-context";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import { yearViewChanged } from "../../../redux/slices/yearViewSlice";
import { AppThemeProvider } from "../../../theme/AppThemeProvider";
import { fakeApi, type Call, type Handler } from "../../../test/fakeApi";
import { templates } from "../../../test/letters";
import { signInAs, signOut } from "../../../test/session";
import type { UserRole } from "../../../types";
import SettingsPage from "../Settings";

const OURS = { key: "abc", kind: "joining" as const, name: "Our letter", body: "Dear {name}, join us.", ready: false, changed: false, selected: false };

function openPage(extra: Record<string, Handler> = {}, who: { role?: UserRole; permissions?: string[] } = {}, at = "/settings?tab=letters") {
  signInAs(who.role ?? "school_admin", who.permissions);
  const calls = fakeApi({ "GET /letters/templates": () => templates([OURS]), ...extra });
  const router = createMemoryRouter([{ path: "/settings", element: <SettingsPage /> }], { initialEntries: [at] });
  render(
    <Provider store={store}>
      <AppThemeProvider>
        <ToastProvider>
          <RouterProvider router={router} />
        </ToastProvider>
      </AppThemeProvider>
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

const writes = (calls: Call[]) => calls.filter((c) => c.method !== "GET").map((c) => ({ method: c.method, path: c.path, body: c.body }));
const card = async (name: string) => (await screen.findByRole("heading", { name })).closest("li")!;

describe("Settings > Letter templates", () => {
  it("is there for those who may change letters, and not for others", async () => {
    openPage({}, { role: "receptionist", permissions: ["letters.view"] }, "/settings");
    expect(screen.queryByRole("button", { name: "Letter templates" })).not.toBeInTheDocument();
    cleanup();
    openPage({}, { role: "receptionist", permissions: ["letters.view", "letters.manage"] }, "/settings");
    expect(screen.getByRole("button", { name: "Letter templates" })).toBeInTheDocument();
  });

  it("shows the joining templates with the one in use, and the experience ones under their own tab", async () => {
    const { user } = openPage();
    expect(await card("Appointment letter")).toHaveTextContent("In use");
    expect(await card("Joining letter (short)")).not.toHaveTextContent("In use");
    expect(screen.queryByRole("heading", { name: "Experience certificate" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: /Experience letter/ }));
    expect(await card("Experience certificate")).toHaveTextContent("In use");
    expect(screen.queryByRole("heading", { name: "Appointment letter" })).not.toBeInTheDocument();
  });

  it("are only looked at while a year that is over is open", async () => {
    store.dispatch(yearViewChanged("old-year"));
    openPage();
    await card("Our letter");
    expect(screen.queryByRole("button", { name: /^(Add template|Use |Edit |Remove )/ })).not.toBeInTheDocument();
    store.dispatch(yearViewChanged(null));
  });

  it("selects another one", async () => {
    const { calls, user } = openPage({ "PUT /letters/templates/abc/select": () => templates([{ ...OURS, selected: true }]) });
    await user.click(within(await card("Our letter")).getByRole("button", { name: "Use Our letter" }));
    await waitFor(async () => expect(await card("Our letter")).toHaveTextContent("In use"));
    expect(writes(calls).map((w) => `${w.method} ${w.path}`)).toEqual(["PUT /letters/templates/abc/select"]);
  });

  it("adds one, putting in the words the app fills", async () => {
    const { calls, user } = openPage({ "POST /letters/templates": () => templates([OURS, { ...OURS, key: "new", name: "Second" }]) });
    await card("Our letter");
    await user.click(screen.getByRole("button", { name: "Add template" }));
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByText("Name the template")).toBeInTheDocument();
    expect(screen.getByText("Write the letter")).toBeInTheDocument();
    await user.type(screen.getByRole("textbox", { name: /^Name/ }), "Second");
    await user.type(screen.getByRole("textbox", { name: /^Letter/ }), "Dear ");
    await user.click(screen.getByRole("button", { name: "Insert {name}" }));
    expect(screen.getByRole("textbox", { name: /^Letter/ })).toHaveValue("Dear {name}");
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(writes(calls)).toEqual([{ method: "POST", path: "/letters/templates", body: { kind: "joining", name: "Second", body: "Dear {name}" } }]));
    expect(await card("Second")).toBeInTheDocument();
  });

  it("changes one, and shows the server's word about a gap it cannot fill", async () => {
    const { user } = openPage({
      "PUT /letters/templates/abc": () =>
        new Response(JSON.stringify({ success: false, message: "Invalid request data", code: "VALIDATION_ERROR", details: [{ path: "body", message: "The app cannot fill {naam}." }] }), { status: 400, headers: { "Content-Type": "application/json" } }),
    });
    await user.click(within(await card("Our letter")).getByRole("button", { name: "Edit Our letter" }));
    expect(screen.getByRole("textbox", { name: /^Letter/ })).toHaveValue("Dear {name}, join us.");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("The app cannot fill {naam}.")).toBeInTheDocument();
  });

  it("removes one of the school's own after asking; a ready one that was changed can go back", async () => {
    const changed = templates([OURS]);
    changed.templates[1] = { ...changed.templates[1], changed: true };
    const { calls, user } = openPage({
      "GET /letters/templates": () => changed,
      "DELETE /letters/templates/abc": () => templates(),
      "DELETE /letters/templates/joining-short": () => templates(),
    });
    // A ready one that is as it came has nothing to remove.
    expect(within(await card("Appointment letter")).queryByRole("button", { name: /Remove|ready wording/ })).not.toBeInTheDocument();
    await user.click(within(await card("Joining letter (short)")).getByRole("button", { name: "Bring back the ready wording of Joining letter (short)" }));
    await user.click(screen.getByRole("button", { name: "Bring it back" }));
    await waitFor(() => expect(writes(calls).map((w) => w.path)).toEqual(["/letters/templates/joining-short"]));
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Our letter" })).not.toBeInTheDocument());
  });
});
