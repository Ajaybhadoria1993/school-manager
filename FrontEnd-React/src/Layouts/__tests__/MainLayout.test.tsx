import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { RouterProvider, createMemoryRouter } from "react-router";
import { allApiSlices } from "../../redux/api/apiRoot";
import { authChecked } from "../../redux/slices/authSlice";
import store from "../../redux/store";
import { fakeApi } from "../../test/fakeApi";
import { signInAs, signOut } from "../../test/session";
import { AppThemeProvider } from "../../theme/AppThemeProvider";
import MainLayout from "../MainLayout";

vi.mock("../../hooks/useLiveNotifications", () => ({ useLiveNotifications: () => undefined }));
vi.mock("../../components/layout/Sidebar", () => ({ Sidebar: () => null }));
vi.mock("../../components/layout/Topbar", () => ({ Topbar: () => null }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  signOut();
  for (const slice of allApiSlices) store.dispatch(slice.util.resetApiState());
});

describe("the app's shell", () => {
  /**
   * The pane that scrolls must hold what is placed absolutely inside it (the hidden radio buttons of a long attendance sheet): otherwise
   * those reach down the whole document, and the page itself scrolls past the app into blank space (2026-12-03). jsdom lays nothing out,
   * so what is checked is that the pane is positioned.
   */
  it("keeps what is inside the scrolling pane inside it", async () => {
    signInAs("teacher");
    // The shell waits until the session has been looked at.
    store.dispatch(authChecked());
    fakeApi({});
    // jsdom has no scrolling.
    Element.prototype.scrollTo = () => undefined;
    const router = createMemoryRouter([{ path: "/", element: <MainLayout />, children: [{ path: "/dashboard", element: <p>A page</p> }] }], { initialEntries: ["/dashboard"] });
    render(
      <Provider store={store}>
        <AppThemeProvider>
          <RouterProvider router={router} />
        </AppThemeProvider>
      </Provider>
    );
    expect(await screen.findByText("A page")).toBeInTheDocument();
    expect(screen.getByRole("main")).toHaveClass("relative", "overflow-y-auto");
  });
});
