import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { RouterProvider, createMemoryRouter } from "react-router";
import { ToastProvider } from "../../../components/ui/toast-context";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import type { InactivePage, InactiveStudent } from "../../../types";
import { fakeApi, type Call, type Handler } from "../../../test/fakeApi";
import { InactiveStudentsList } from "../../../components/students/status/InactiveStudentsList";
import InactiveStudentsPage from "../InactiveStudents";

const ASHA: InactiveStudent = {
  id: "s1",
  name: "Asha Verma",
  gender: "Female",
  admissionNumber: "ADM-2026-0001",
  dateOfBirth: "2016-05-14",
  className: "Class 5",
  sectionName: "A",
  sectionCount: 1,
  rollNumber: 7,
  parentName: "Ravi Verma",
  parentMobile: "9876543210",
  reason: "Left the school",
  transfer: null,
  inactiveAt: "2026-10-25T10:30:00.000Z",
  inactiveBy: { name: "Meena Singh", role: "school_admin" },
};
const KABIR: InactiveStudent = { ...ASHA, id: "s2", name: "Kabir Rao", admissionNumber: "ADM-2026-0002", rollNumber: null, reason: null, inactiveBy: { name: "Dev Patel", role: "principal" } };

const pageOf = (items: InactiveStudent[]): InactivePage => ({ items, page: 1, limit: 20, total: items.length, totalPages: 1 });

function school(items: InactiveStudent[], extra: Record<string, Handler> = {}): Call[] {
  return fakeApi({ "GET /students/inactive": () => pageOf(items), ...extra });
}

function openPage() {
  const router = createMemoryRouter(
    [
      { path: "/school/students/inactive", element: <InactiveStudentsList /> },
      { path: "/school/students", element: <p>The students</p> },
      { path: "/school/students/:id", element: <p>One student</p> },
    ],
    { initialEntries: ["/school/students/inactive"] }
  );
  render(
    <Provider store={store}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </Provider>
  );
  return { router, user: userEvent.setup() };
}

afterEach(() => {
  cleanup();
  for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
  vi.unstubAllGlobals();
});

const posts = (calls: Call[], path: string) => calls.filter((c) => c.method === "POST" && c.path === path);

describe("the old address of the inactive students (2026-11-22: they are a tab of the Students page now)", () => {
  it("sends to the Students page with the Inactive tab open", async () => {
    const router = createMemoryRouter(
      [
        { path: "/school/students/inactive", element: <InactiveStudentsPage /> },
        { path: "/school/students", element: <p>The students</p> },
      ],
      { initialEntries: ["/school/students/inactive"] }
    );
    render(<RouterProvider router={router} />);
    expect(await screen.findByText("The students")).toBeInTheDocument();
    expect(router.state.location.pathname + router.state.location.search).toBe("/school/students?tab=inactive");
  });
});

describe("the inactive students", () => {
  it("lists inactive students and their history without in-page status tabs", async () => {
    school([ASHA, KABIR]);
    openPage();
    expect(await screen.findByRole("table", { name: "Inactive students" })).toBeInTheDocument();
    expect(await screen.findByText("Asha Verma")).toBeInTheDocument();
    const row = screen.getByText("Asha Verma").closest("tr")!;
    expect(row).toHaveTextContent("ADM-2026-0001");
    expect(row).toHaveTextContent("Class 5");
    expect(row).toHaveTextContent("25 Oct 2026, 4:00 pm");
    expect(row).toHaveTextContent("by Meena Singh · Left the school");
    expect(screen.queryByRole("navigation", { name: "Students by status" })).not.toBeInTheDocument();
    expect(screen.queryByText(/delete|recycle/i)).not.toBeInTheDocument();
  });

  it("the name opens the student's page, where their details are", async () => {
    school([ASHA]);
    expect(((openPage(), await screen.findByRole("link", { name: "Asha Verma" })) as HTMLAnchorElement).getAttribute("href")).toBe("/school/students/s1");
  });

  it("nobody inactive says so, and points back to the active students", async () => {
    school([]);
    openPage();
    expect(await screen.findByRole("heading", { name: "No inactive students" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to the active students" })).toHaveAttribute("href", "/school/students");
  });

  it("Make active brings one student back with one request, and the row goes", async () => {
    let items = [ASHA, KABIR];
    const calls = school([], {
      "GET /students/inactive": () => pageOf(items),
      "POST /students/reactivate": (body) => {
        items = items.filter((i) => !(body as { ids: string[] }).ids.includes(i.id));
        return { reactivated: 1, skipped: 0, rollNumbersLost: 0 };
      },
    });
    const { user } = openPage();
    await user.click(await screen.findByRole("button", { name: "Make Asha Verma active" }));
    await user.click(await screen.findByRole("button", { name: /^Yes/ }));
    await waitFor(() => expect(screen.queryByText("Asha Verma")).not.toBeInTheDocument());
    expect(posts(calls, "/students/reactivate")).toHaveLength(1);
    expect(posts(calls, "/students/reactivate")[0].body).toEqual({ ids: ["s1"] });
    expect(screen.getByText("Kabir Rao")).toBeInTheDocument();
  });

  it("chosen students are made active together", async () => {
    const calls = school([ASHA, KABIR], { "POST /students/reactivate": () => ({ reactivated: 2, skipped: 0, rollNumbersLost: 0 }) });
    const { user } = openPage();
    await user.click(await screen.findByRole("checkbox", { name: "Select all students on this page" }));
    expect(screen.getByText("2 selected")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Make selected active" }));
    await user.click(await screen.findByRole("button", { name: /^Yes/ }));
    await waitFor(() => expect(posts(calls, "/students/reactivate")).toHaveLength(1));
    expect(posts(calls, "/students/reactivate")[0].body).toEqual({ ids: ["s1", "s2"] });
  });

  it("a parent's number another student has: asked if they are related; No takes another number", async () => {
    let tries = 0;
    const message = "Ravi Verma's number is also on Kabir Rao. If Asha Verma is not related, enter another number for the parent login";
    const calls = school([ASHA], {
      "POST /students/reactivate": () =>
        ++tries === 1
          ? new Response(
              JSON.stringify({ success: false, message, code: "RELATION_NEEDED", details: [{ path: "s1", message, studentId: "s1", name: "Asha Verma", parent: "Ravi Verma", others: ["Kabir Rao"] }] }),
              { status: 409, headers: { "Content-Type": "application/json" } }
            )
          : { reactivated: 1, skipped: 0, rollNumbersLost: 0 },
    });
    const { user } = openPage();
    await user.click(await screen.findByRole("button", { name: "Make Asha Verma active" }));
    await user.click(await screen.findByRole("button", { name: /^Yes/ }));
    const ask = await screen.findByRole("dialog", { name: "Are the children related?" });
    expect(ask).toHaveTextContent("Is Asha Verma related to Kabir Rao?");
    // Never switched off (useGuardedSave, 2026-12-24): pressed with no answer, it says what is missing and sends nothing more.
    await user.click(within(ask).getByRole("button", { name: "Make active" }));
    expect(await within(ask).findByRole("alert")).toHaveTextContent("Answer for every student first");
    expect(posts(calls, "/students/reactivate")).toHaveLength(1);
    await user.click(within(ask).getByRole("radio", { name: "No" }));
    expect(ask).toHaveTextContent("a number of their own for the parent login");
    await user.type(within(ask).getByRole("textbox"), "9811122233");
    await user.click(within(ask).getByRole("button", { name: "Make active" }));
    await waitFor(() => expect(posts(calls, "/students/reactivate")).toHaveLength(2));
    expect(posts(calls, "/students/reactivate")[1].body).toEqual({ ids: ["s1"], relations: [{ studentId: "s1", mobile: "9811122233" }] });
  });

  it("says when a student came back without their roll number", async () => {
    school([ASHA], { "POST /students/reactivate": () => ({ reactivated: 1, skipped: 0, rollNumbersLost: 1 }) });
    const { user } = openPage();
    await user.click(await screen.findByRole("button", { name: "Make Asha Verma active" }));
    await user.click(await screen.findByRole("button", { name: /^Yes/ }));
    expect(await screen.findByText(/1 came back without a roll number/)).toBeInTheDocument();
  });
});
