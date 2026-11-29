import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Link, RouterProvider, createMemoryRouter } from "react-router";
import { PageBackNav } from "../PageBackNav";

/**
 * The app's one "go back" (2026-11-28, the owner: "jis screen se andar aaya hu wahi chahiye, har jagah, dashboard nahi"): the arrow goes back to
 * the screen the person came from; only a page opened straight from its address (nothing in the app before it) goes to the crumb before it.
 */
const page = (name: string) => () => <p>{name}</p>;
function Fees() {
  return (
    <>
      <p>The fee page</p>
      <PageBackNav crumbs={[{ label: "Dashboard", to: "/dashboard" }, { label: "Fee structure" }]} />
    </>
  );
}

function openAt(entries: string[]) {
  const router = createMemoryRouter(
    [
      { path: "/dashboard", Component: page("The dashboard") },
      {
        path: "/school/students",
        Component: () => (
          <Link to="/fees/structure" className="block">
            Open fees
          </Link>
        ),
      },
      { path: "/fees/structure", Component: Fees },
    ],
    { initialEntries: entries }
  );
  render(<RouterProvider router={router} />);
  return { router, user: userEvent.setup() };
}

afterEach(cleanup);

describe("the Back arrow", () => {
  it("goes back to the screen the person came from, not to the crumb before", async () => {
    const { router, user } = openAt(["/school/students"]);
    await user.click(screen.getByRole("link", { name: "Open fees" }));
    expect(await screen.findByText("The fee page")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Back" }));
    expect(router.state.location.pathname).toBe("/school/students");
  });

  it("a page opened straight from its address goes to the crumb before it", async () => {
    const { router, user } = openAt(["/fees/structure"]);
    await user.click(await screen.findByRole("button", { name: "Back to Dashboard" }));
    expect(router.state.location.pathname).toBe("/dashboard");
  });

  it("a page's own way back (onBack) still comes first", async () => {
    let asked = 0;
    const router = createMemoryRouter(
      [
        { path: "/a", Component: () => <Link to="/b">to b</Link> },
        { path: "/b", Component: () => <PageBackNav crumbs={[{ label: "A", to: "/a" }, { label: "B" }]} onBack={() => (asked += 1)} /> },
      ],
      { initialEntries: ["/a"] }
    );
    render(<RouterProvider router={router} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole("link", { name: "to b" }));
    await user.click(await screen.findByRole("button", { name: /^Back/ }));
    expect(asked).toBe(1);
    expect(router.state.location.pathname).toBe("/b");
  });
});
