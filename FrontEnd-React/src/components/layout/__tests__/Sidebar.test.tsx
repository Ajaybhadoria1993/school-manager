import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router";
import store from "../../../redux/store";
import { sessionStarted, signedOut } from "../../../redux/slices/authSlice";
import { Sidebar } from "../Sidebar";
import { fakeApi } from "../../../test/fakeApi";

/**
 * The menu stands under headings (2026-11-29). Timetable is one expandable row under Academics, with School timings and Class timetables
 * nested inside it; Attendance is one under Attendance & leave.
 */

const signIn = (role = "school_admin") =>
  store.dispatch(
    sessionStarted({
      user: { id: "u1", name: "Asha Verma", email: "asha@sunrise.example", username: null, role, tenantId: "t1", emailVerifiedAt: null },
      tenant: { id: "t1", name: "Sunrise Public School", approvalStatus: "approved", isActive: true, mediums: [] },
    } as never)
  );

function openMenu(path = "/school/classes") {
  signIn();
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[path]}>
        <Sidebar mobileOpen={false} onClose={() => {}} />
      </MemoryRouter>
    </Provider>
  );
}

afterEach(() => {
  cleanup();
  act(() => {
    store.dispatch(signedOut());
  });
  try {
    localStorage.clear();
  } catch {
    // Nothing remembered to clear.
  }
});

const row = (name: string) => screen.getByRole("button", { name });
/** The pages nested under a row. */
const nestedOf = (name: string) => within(document.getElementById(row(name).getAttribute("aria-controls")!)!);
const timetableRow = () => row("Timetable");
const nested = () => nestedOf("Timetable");

describe("the menu: its headings in order, with every page one click away (2026-11-29)", () => {
  const headings = () => [...screen.getByRole("navigation", { name: "Main" }).querySelectorAll("p")].map((p) => p.textContent);

  it("draws Main, People, Academics, Attendance & leave, Finance & transport, Office, School setup and Account", () => {
    openMenu("/dashboard");
    expect(headings()).toEqual(["Main", "People", "Academics", "Attendance & leave", "Finance & transport", "Office", "School setup", "Account"]);
  });

  it("has no Settings: it is in the account menu at the top (2026-12-20)", () => {
    openMenu("/dashboard");
    expect(screen.queryByRole("link", { name: "Settings" })).not.toBeInTheDocument();
  });

  it("has no folding Manage school row: its pages are plain links under their headings", () => {
    openMenu("/dashboard");
    expect(screen.queryByRole("button", { name: "Manage school" })).not.toBeInTheDocument();
    for (const [name, href] of [
      ["Documents", "/documents"],
      ["Academic years", "/school/academic-years"],
      ["Promotion", "/school/promotion"],
    ]) {
      const link = screen.getByRole("link", { name });
      expect(link).toHaveAttribute("href", href);
      expect(link.closest("[inert]"), name).toBeNull();
    }
  });
});

describe("the menu: what waits for the platform team (2026-12-20)", () => {
  it("counts the role change requests beside Role changes, and the schools beside Schools", async () => {
    fakeApi({
      "GET /tenants/counts": () => ({ pending: 3 }),
      "GET /tenants/role-changes": () => ({ items: [{ id: "r1" }, { id: "r2" }] }),
    });
    signIn("super_admin");
    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={["/dashboard"]}>
          <Sidebar mobileOpen={false} onClose={() => {}} />
        </MemoryRouter>
      </Provider>
    );
    await waitFor(() => expect(screen.getByRole("link", { name: /Role changes/ })).toHaveTextContent("2"));
    expect(screen.getByRole("link", { name: /Schools/ })).toHaveTextContent("3");
    vi.unstubAllGlobals();
  });
});

describe("the menu: Timetable under Academics with its two pages nested under it", () => {
  it("shows one Timetable row at the main sidebar level, closed, with its two pages nested inside", () => {
    openMenu("/school/classes");
    expect(timetableRow()).toHaveAttribute("aria-expanded", "false");
    // The two pages are only inside the Timetable row's panel.
    // Leave & arrangements (2026-11-24) is a row of its own at the side, not a page of Timetable.
    expect(nested().getAllByRole("link").map((a) => a.textContent)).toEqual(["School timings", "Class timetables", "Teacher timetable", "Exam timetable"]);
    expect(screen.getByRole("link", { name: "Leave & arrangements" })).toHaveAttribute("href", "/school/arrangements");
    expect(screen.getAllByRole("link", { name: "School timings" })).toHaveLength(1);
    expect(screen.queryByRole("link", { name: "Timetable" })).not.toBeInTheDocument();
  });

  it("clicking Timetable opens its two pages, clicking it again closes them", async () => {
    const user = userEvent.setup();
    openMenu("/school/classes");
    await user.click(timetableRow());
    expect(timetableRow()).toHaveAttribute("aria-expanded", "true");
    expect(nested().getByRole("link", { name: "School timings" })).toHaveAttribute("href", "/school/timings");
    expect(nested().getByRole("link", { name: "Class timetables" })).toHaveAttribute("href", "/school/timetable");
    await user.click(timetableRow());
    expect(timetableRow()).toHaveAttribute("aria-expanded", "false");
  });

  it("is open on one of its pages, and that page is the one lit", () => {
    openMenu("/school/timings");
    expect(timetableRow()).toHaveAttribute("aria-expanded", "true");
    expect(nested().getByRole("link", { name: "School timings" })).toHaveAttribute("aria-current", "page");
    expect(nested().getByRole("link", { name: "Class timetables" })).not.toHaveAttribute("aria-current");
  });

  it("the subjects page and a teacher's week, which sit under /school/timetable, light Class timetables and keep the row open", () => {
    openMenu("/school/timetable/subjects");
    expect(timetableRow()).toHaveAttribute("aria-expanded", "true");
    expect(nested().getByRole("link", { name: "Class timetables" })).toHaveAttribute("aria-current", "page");
  });

  it("keeps class setup under the single Classes entry, with one row each for Students, Teachers and Timetable", () => {
    openMenu("/school/classes");
    const names = screen.getAllByRole("link").map((a) => a.textContent);
    // Exam is a row of its own (it was Test & Exam under Manage school).
    expect(names).toEqual(expect.arrayContaining(["Classes", "Promotion", "Exam", "Teachers"]));
    expect(names).not.toContain("Active teachers");
    expect(names).not.toContain("Inactive teachers");
    expect(names).not.toContain("Manage Teacher");
    expect(names).not.toContain("Manage Students");
    expect(screen.getAllByRole("link", { name: "Classes" })).toHaveLength(1);
    // One row that opens the page (its lists are tabs there), not a folding submenu.
    expect(screen.getAllByRole("link", { name: "Students" })).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Students" })).not.toBeInTheDocument();
    // Teachers is a single row too: it opens its page, which has the Active / Inactive tabs.
    expect(screen.getAllByRole("link", { name: "Teachers" })).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Teachers" })).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Timetable" })).toHaveLength(1);
    expect(screen.getByRole("link", { name: "Classes" })).toHaveAttribute("aria-current", "page");
    expect(screen.queryByRole("link", { name: "Classes & Sections" })).not.toBeInTheDocument();
  });

  it("Students is one row that opens the page; the active, new and inactive lists are tabs there, not menu entries", () => {
    openMenu("/school/students");
    const link = screen.getByRole("link", { name: "Students" });
    expect(link).toHaveAttribute("href", "/school/students");
    expect(link).toHaveAttribute("aria-current", "page");
    expect(screen.queryByRole("link", { name: "Inactive students" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Active students" })).not.toBeInTheDocument();
  });

  it("Teachers is one row that opens the page; the active and inactive lists are tabs there, not menu entries", () => {
    openMenu("/teachers");
    const link = screen.getByRole("link", { name: "Teachers" });
    expect(link).toHaveAttribute("href", "/teachers");
    expect(link).toHaveAttribute("aria-current", "page");
    expect(screen.queryByRole("link", { name: "Active teachers" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Inactive teachers" })).not.toBeInTheDocument();
  });

  it("an inactive teacher's list (the tab, or the old address) keeps the same Teachers row lit", () => {
    openMenu("/teachers/inactive");
    expect(screen.getByRole("link", { name: "Teachers" })).toHaveAttribute("aria-current", "page");
  });
});

describe("the menu: Attendance with its three pages nested under it", () => {
  it("is one row at the first level, closed; clicking it opens Student, Teacher and Staff, and clicking again closes them", async () => {
    const user = userEvent.setup();
    openMenu("/dashboard");
    expect(row("Attendance")).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("link", { name: "Attendance" })).not.toBeInTheDocument();
    await user.click(row("Attendance"));
    expect(row("Attendance")).toHaveAttribute("aria-expanded", "true");
    expect(nestedOf("Attendance").getAllByRole("link").map((a) => [a.textContent, a.getAttribute("href")])).toEqual([
      ["Student", "/attendance/students"],
      ["Teacher", "/attendance/teachers"],
      ["Staff", "/attendance/staff"],
      ["QR code", "/attendance/qr"],
      ["Paid leave", "/attendance/paid-leave"],
    ]);
    await user.click(row("Attendance"));
    expect(row("Attendance")).toHaveAttribute("aria-expanded", "false");
  });

  it("is open on one of its pages, and only that page is lit (not the Teacher entry of the menu with the same word)", () => {
    openMenu("/attendance/teachers");
    expect(row("Attendance")).toHaveAttribute("aria-expanded", "true");
    expect(nestedOf("Attendance").getByRole("link", { name: "Teacher" })).toHaveAttribute("aria-current", "page");
    expect(screen.getAllByRole("link").filter((a) => a.getAttribute("aria-current") === "page")).toHaveLength(1);
  });

  it("the Teachers row and Staff stay beside Attendance, with the Teachers row selected", () => {
    openMenu("/teachers");
    expect(row("Attendance")).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByRole("link", { name: "Teachers" })).toHaveAttribute("aria-current", "page");
    expect(screen.getAllByRole("link", { name: "Staff" }).map((a) => a.getAttribute("href"))).toEqual(["/staff", "/attendance/staff"]);
  });
});
