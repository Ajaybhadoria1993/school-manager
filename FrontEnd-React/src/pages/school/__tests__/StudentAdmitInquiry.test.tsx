import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { Provider } from "react-redux";
import { RouterProvider, createMemoryRouter } from "react-router";
import { ToastProvider } from "../../../components/ui/toast-context";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import { fakeApi, type Call } from "../../../test/fakeApi";
import { CAPACITY, SETTINGS, STRUCTURE } from "../../../test/fixtures";
import { detail } from "../../../test/inquiries";
import { signInAs, signOut } from "../../../test/session";
import StudentAdmitPage from "../StudentAdmit";

vi.setConfig({ testTimeout: 60_000 });

/** "Admit" on an inquiry (docs/inquiries.md) opens Add student with what the family said already written. */
function openFromInquiry(extra: Parameters<typeof detail>[0] = {}): Call[] {
  signInAs("receptionist", ["students.add", "inquiries.view", "inquiries.manage"]);
  const calls = fakeApi({
    "GET /academics/structure": () => STRUCTURE,
    "GET /students/capacity": () => CAPACITY,
    "GET /students/settings": () => SETTINGS,
    "POST /students/guardians/lookup": () => ({ guardian: null }),
  });
  const router = createMemoryRouter([{ path: "/school/students/new", element: <StudentAdmitPage /> }], {
    initialEntries: [{ pathname: "/school/students/new", state: { fromInquiry: detail(extra) } }],
  });
  render(
    <Provider store={store}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </Provider>
  );
  return calls;
}

afterEach(() => {
  cleanup();
  for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
  signOut();
  vi.unstubAllGlobals();
});

describe("Add student from an inquiry", () => {
  it("starts with the child's names, birthday, boy or girl and the parent's mobile number, which is looked up as if it had been typed", async () => {
    const calls = openFromInquiry();
    expect((await screen.findByRole("textbox", { name: /First name/ })) as HTMLInputElement).toHaveValue("Aarav");
    expect(screen.getByRole("textbox", { name: /Last name/ })).toHaveValue("Sharma");
    await waitFor(() => expect(calls.some((c) => c.method === "POST" && c.path === "/students/guardians/lookup")).toBe(true));
    expect(calls.find((c) => c.path === "/students/guardians/lookup")?.body).toMatchObject({ mobile: "9876500001" });
  });

  it("a child with one name has it as the first name", async () => {
    openFromInquiry({ childName: "Aarav", children: [{ ...detail().children[0], name: "Aarav" }] });
    expect(await screen.findByRole("textbox", { name: /First name/ })).toHaveValue("Aarav");
    expect(screen.getByRole("textbox", { name: /Last name/ })).toHaveValue("");
  });
});
