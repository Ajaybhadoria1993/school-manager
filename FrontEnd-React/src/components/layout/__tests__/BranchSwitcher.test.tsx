import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { MemoryRouter, useLocation } from "react-router";
import { allApiSlices } from "../../../redux/api/apiRoot";
import { useGetStructureQuery } from "../../../redux/api/academicsApi";
import store from "../../../redux/store";
import { sessionStarted } from "../../../redux/slices/authSlice";
import { mediumChanged } from "../../../redux/slices/mediumSlice";
import { yearViewChanged } from "../../../redux/slices/yearViewSlice";
import { clearTokens, setTokens } from "../../../utils/auth";
import { BranchSwitcher } from "../BranchSwitcher";
import { MediumSwitcher } from "../MediumSwitcher";

/**
 * A school with two branches (two addresses): the top bar has a Branch switch (the address shows when the pointer rests on it) and, for a
 * branch with more than one medium, a Medium switch with only that branch's mediums.
 */

const VIJAY = { key: "main", name: "Vijay Nagar", address: "12 MG Road, Indore, Madhya Pradesh 452010" };
const PALASIA = { key: "b1", name: "Palasia", address: "5 AB Road, Indore, Madhya Pradesh 452001" };
const SIDES = [
  { id: "t1", label: "English Medium", branch: VIJAY },
  { id: "t2", label: "English Medium", branch: PALASIA },
  { id: "t3", label: "Hindi Medium", branch: PALASIA },
];

const signIn = (mediums: object[] = SIDES, role = "school_admin") =>
  store.dispatch(
    sessionStarted({
      user: { id: "u1", name: "Asha Verma", email: "asha@sunrise.example", username: null, role, tenantId: "t1", emailVerifiedAt: null },
      tenant: { id: "t1", name: "Sunrise Public School", approvalStatus: "approved", isActive: true, mediums },
    } as never)
  );

function Page() {
  const { data } = useGetStructureQuery();
  const { pathname } = useLocation();
  return (
    <>
      <p>Classes: {data?.data.classes.length ?? "..."}</p>
      <p>At {pathname}</p>
    </>
  );
}

function openApp() {
  const asked: (string | null)[] = [];
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = input instanceof Request ? input : new Request(input, init);
    const side = request.headers.get("X-School-Medium");
    asked.push(side);
    const classes = Array.from({ length: side === "t2" ? 4 : side === "t3" ? 3 : 7 }, (_, i) => ({ id: `c${i}`, name: `Class ${i + 1}`, sections: [] }));
    return new Response(JSON.stringify({ success: true, data: { academicYear: null, settings: {}, departments: [], classes, totals: {} } }), { status: 200, headers: { "Content-Type": "application/json" } });
  });
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={["/school/classes"]}>
        <BranchSwitcher />
        <MediumSwitcher />
        <Page />
      </MemoryRouter>
    </Provider>
  );
  return { asked, user: userEvent.setup() };
}

const branchBox = () => screen.findByRole("button", { name: "Branch" });

beforeEach(() => {
  setTokens("token-1", "refresh-1");
  sessionStorage.clear();
  store.dispatch(mediumChanged(null));
  store.dispatch(yearViewChanged(null));
  for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  clearTokens();
});

describe("the branch switch in the top bar", () => {
  it("starts on the first branch, its address shown on hover; its one medium needs no Medium switch", async () => {
    signIn();
    openApp();
    const box = await branchBox();
    expect(box).toHaveTextContent("Vijay Nagar");
    expect(box).toHaveAttribute("title", VIJAY.address);
    await screen.findByText("Classes: 7");
    expect(screen.queryByRole("button", { name: "Medium" })).not.toBeInTheDocument();
  });

  it("lists every branch with its address, and moving opens the branch's first medium on the dashboard", async () => {
    signIn();
    const { user, asked } = openApp();
    await user.click(await branchBox());
    const rows = screen.getAllByRole("menuitemradio");
    expect(rows.map((r) => r.textContent)).toEqual([`Vijay Nagar${VIJAY.address}`, `Palasia${PALASIA.address}`]);
    expect(rows[1]).toHaveAttribute("title", PALASIA.address);
    await user.click(rows[1]);
    expect(await branchBox()).toHaveTextContent("Palasia");
    await screen.findByText("At /dashboard");
    await screen.findByText("Classes: 4");
    expect(asked.at(-1)).toBe("t2");
  });

  it("in a branch with two mediums, the Medium switch lists only that branch's", async () => {
    signIn();
    store.dispatch(mediumChanged("t2"));
    const { user, asked } = openApp();
    const medium = await screen.findByRole("button", { name: "Medium" });
    await user.click(medium);
    expect(screen.getAllByRole("menuitemradio").map((r) => r.textContent)).toEqual(["English Medium", "Hindi Medium"]);
    await user.click(screen.getByRole("menuitemradio", { name: "Hindi Medium" }));
    await screen.findByText("Classes: 3");
    expect(asked.at(-1)).toBe("t3");
    expect(await branchBox()).toHaveTextContent("Palasia");
  });

  it("is not there for a school with one branch", async () => {
    signIn([
      { id: "t1", label: "English Medium" },
      { id: "t2", label: "Hindi Medium" },
    ]);
    openApp();
    await screen.findByText("Classes: 7");
    expect(screen.queryByRole("button", { name: "Branch" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Medium" })).toBeInTheDocument();
  });
});
