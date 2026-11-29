import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { RouterProvider, createMemoryRouter } from "react-router";
import { NAV_ITEMS, activeNavItem, navVisible } from "../../../components/layout/nav-config";
import { ToastProvider } from "../../../components/ui/toast-context";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import { fakeApi, type Handler } from "../../../test/fakeApi";
import { letter } from "../../../test/letters";
import { signInAs, signOut } from "../../../test/session";
import type { AuthUser, UserRole } from "../../../types";
import MyLettersPage from "../MyLetters";

function openPage(handlers: Record<string, Handler>) {
  signInAs("teacher");
  const calls = fakeApi(handlers);
  const router = createMemoryRouter([{ path: "/my-letters", element: <MyLettersPage /> }], { initialEntries: ["/my-letters"] });
  render(
    <Provider store={store}>
      <ToastProvider>
        <RouterProvider router={router} />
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

describe("My letters", () => {
  it("lists the person's letters and opens one to download", async () => {
    const { calls, user } = openPage({
      "GET /letters/me": () => ({ items: [{ id: "l-rita", kind: "joining", number: "JL/2026-2027/0001", issuedOn: "2026-06-15" }] }),
      "GET /letters/me/l-rita": () => letter(),
    });
    const row = (await screen.findByText("Joining letter")).closest("li")!;
    expect(row).toHaveTextContent("JL/2026-2027/0001");
    expect(row).toHaveTextContent("15 Jun 2026");
    await user.click(within(row).getByRole("button", { name: "View and download Joining letter JL/2026-2027/0001" }));
    expect(await screen.findByRole("article", { name: "Joining letter JL/2026-2027/0001" })).toHaveTextContent("We appoint you.");
    expect(screen.getByRole("button", { name: "Download / Print" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cancel letter" })).not.toBeInTheDocument();
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual(["GET /letters/me", "GET /letters/me/l-rita"]);
  });

  it("says so when there is none", async () => {
    openPage({ "GET /letters/me": () => ({ items: [] }) });
    expect(await screen.findByText("No letters yet")).toBeInTheDocument();
  });
});

describe("the menu", () => {
  const user = (role: UserRole, permissions: string[] = []) => ({ id: "u", name: "A", role, tenantId: "t", permissions, schoolPermissions: permissions }) as unknown as AuthUser;
  const menu = (u: AuthUser) => NAV_ITEMS.filter((i) => navVisible(i, u)).map((i) => i.href);

  it("gives the school Letters, and a teacher or staff member My letters", () => {
    expect(menu(user("school_admin"))).toContain("/letters");
    expect(menu(user("school_admin"))).not.toContain("/my-letters");
    for (const role of ["teacher", "receptionist", "accountant", "management", "staff"] as const) {
      expect(menu(user(role)), role).toContain("/my-letters");
      expect(menu(user(role)), role).not.toContain("/letters");
    }
    expect(menu(user("parent"))).not.toContain("/my-letters");
  });

  it("gives Letters to whoever the school allowed", () => {
    expect(menu(user("receptionist", ["letters.view"]))).toContain("/letters");
    // A teacher's own list never opens a page about the whole school.
    expect(menu({ ...user("teacher"), permissions: ["letters.view"], schoolPermissions: [] } as AuthUser)).not.toContain("/letters");
  });

  it("lights its own row", () => {
    expect(activeNavItem("/letters")?.label).toBe("Letters");
    expect(activeNavItem("/my-letters")?.label).toBe("My letters");
  });
});
