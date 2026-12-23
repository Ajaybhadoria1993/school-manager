import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { RouterProvider, createMemoryRouter } from "react-router";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import { fakeApi, type Handler } from "../../../test/fakeApi";
import { signInAs, signOut } from "../../../test/session";
import type { Teacher, PersonDocument } from "../../../types";
import { ToastProvider } from "../../ui/toast-context";
import { TeacherProfileCard } from "../../people/PersonProfileCard";

/**
 * The card at the right of a teacher's page (asked 2026-12-05, "student jaisa: kaun se doc diye, kaun se nahi; optional, baad mein upload").
 */

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  signOut();
  allApiSlices.forEach((api) => store.dispatch(api.util.resetApiState()));
});

const teacher = {
  id: "t1",
  name: "Meena Singh",
  isActive: true,
  mobile: "9876500001",
  email: null,
  gender: "Female",
  dateOfBirth: null,
  address: { line1: null, city: null, state: null, pincode: null },
  employeeCode: "T-1",
  designation: "TGT",
  qualification: null,
  joiningDate: "2020-01-01",
} as unknown as Teacher;

const FILE = { name: "PAN card Meena Singh.pdf", size: 4000, contentType: "application/pdf", uploadedAt: "2026-12-05T04:00:00.000Z" };
const docs = (panIn: boolean): { documents: PersonDocument[] } => ({
  documents: [
    { key: "aadhaarCard", label: "Aadhaar card", file: null },
    { key: "panCard", label: "PAN card", file: panIn ? FILE : null },
  ],
});

function open(handlers: Record<string, Handler>, props: { mayChange?: boolean; mayOpenFiles?: boolean; locked?: boolean } = {}) {
  signInAs("school_admin");
  const calls = fakeApi({ "GET /staff/teachers/t1/photo": () => ({ photo: null }), "GET /staff/teachers/t1/resume": () => ({ resume: null }), ...handlers });
  const card = <TeacherProfileCard teacher={teacher} editHref="/teachers/t1/edit" mayChange={props.mayChange ?? true} mayOpenFiles={props.mayOpenFiles ?? true} locked={props.locked ?? false} />;
  render(
    <Provider store={store}>
      <ToastProvider>
        <RouterProvider router={createMemoryRouter([{ path: "/", element: card }])} />
      </ToastProvider>
    </Provider>
  );
  return { calls, user: userEvent.setup() };
}

describe("a teacher's profile card", () => {
  it("says what has come and what has not, and uploads one that has not", async () => {
    let panIn = false;
    const { calls, user } = open({ "GET /staff/teachers/t1/documents": () => docs(panIn), "PUT /staff/teachers/t1/documents/panCard": () => docs((panIn = true)) });
    const list = await screen.findByRole("list", { name: "Documents" });
    expect(within(list).getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      expect.stringContaining("Teacher photo"),
      expect.stringContaining("Resume"),
      expect.stringContaining("Aadhaar card"),
      expect.stringContaining("PAN card"),
    ]);
    expect(within(list).queryAllByLabelText("Done")).toHaveLength(0);
    await user.upload(screen.getByLabelText("Choose a file for PAN card"), new File(["%PDF-1.4"], "pan.pdf", { type: "application/pdf" }));
    expect(await within(list).findByRole("button", { name: "Download PAN card" })).toBeInTheDocument();
    expect(within(list).getAllByLabelText("Done")).toHaveLength(1);
    expect(calls.filter((c) => c.method === "PUT").map((c) => c.path)).toEqual(["/staff/teachers/t1/documents/panCard"]);
  });

  it("shows the details still missing with a way to add them", async () => {
    open({ "GET /staff/teachers/t1/documents": () => docs(false) });
    const details = await screen.findByRole("list", { name: "Details" });
    expect(within(details).getByRole("link", { name: "Add Email" })).toHaveAttribute("href", "/teachers/t1/edit");
    expect(within(details).getByRole("link", { name: "Add Qualification" })).toBeInTheDocument();
    expect(within(details).queryByRole("link", { name: "Add Mobile number" })).toBeNull();
  });

  it("removes a file only after asking", async () => {
    const { calls, user } = open({ "GET /staff/teachers/t1/documents": () => docs(true), "DELETE /staff/teachers/t1/documents/panCard": () => docs(false) });
    await user.click(await screen.findByRole("button", { name: "Remove PAN card" }));
    const dialog = await screen.findByRole("dialog");
    expect(calls.filter((c) => c.method === "DELETE")).toEqual([]);
    await user.click(within(dialog).getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(calls.filter((c) => c.method === "DELETE")).toHaveLength(1));
  });

  it("is only looked at by someone who may not change or open the files", async () => {
    open({ "GET /staff/teachers/t1/documents": () => docs(true) }, { mayChange: false, mayOpenFiles: false });
    const list = await screen.findByRole("list", { name: "Documents" });
    expect(within(list).queryAllByRole("button")).toEqual([]);
    expect(screen.queryByRole("link", { name: /^Add / })).toBeNull();
  });
});
