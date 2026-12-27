import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { RouterProvider, createMemoryRouter } from "react-router";
import { ToastProvider } from "../../../components/ui/toast-context";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import type { StudentDetail, StudentProfile, UserRole } from "../../../types";
import { fakeApi, type Handler } from "../../../test/fakeApi";
import { signInAs, signOut } from "../../../test/session";
import StudentDetailPage from "../StudentDetail";

/** The card at the right of a student's page: how complete the record is, the documents and the details (2026-11-30). */

const ASHA = {
  id: "s1",
  firstName: "Asha",
  lastName: "Verma",
  name: "Asha Verma",
  gender: "Female",
  admissionNumber: "ADM-2026-0001",
  dateOfBirth: "2016-05-14",
  admissionDate: "2026-06-01",
  status: "active",
  place: { enrolmentId: "e1", classId: "c1", className: "Class 1", sectionId: null, sectionName: null, rollNumber: null },
  address: { line1: "12 MG Road", line2: null, city: "Bhopal", state: "Madhya Pradesh", pincode: "462001" },
  bloodGroup: null,
  category: null,
  previousSchool: null,
  custom: {},
  guardians: [],
  enrolments: [],
  siblings: [],
  inactive: null,
  moves: [],
  createdAt: "2026-06-01T00:00:00.000Z",
} as unknown as StudentDetail;

const PROFILE: StudentProfile = {
  photo: false,
  documents: [
    { key: "birthCertificate", label: "Birth certificate", file: { name: "Birth certificate ADM-2026-0001.pdf", size: 100, contentType: "application/pdf", uploadedAt: "2026-11-30T05:00:00.000Z", uploadedBy: "school" } },
    { key: "aadhaarCard", label: "Student's Aadhaar card", file: null },
  ],
  details: [
    { key: "address", label: "Address", done: true },
    { key: "category", label: "Category", done: false },
  ],
};
const RECEIVED: StudentProfile = { ...PROFILE, documents: PROFILE.documents.map((d) => ({ ...d, file: d.file ?? { name: "a.pdf", size: 10, contentType: "application/pdf", uploadedAt: "2026-11-30T06:00:00.000Z", uploadedBy: "school" as const } })) };

function openPage(extra: Record<string, Handler> = {}, who: { role?: UserRole; permissions?: string[] } = {}) {
  signInAs(who.role ?? "school_admin", who.permissions);
  const calls = fakeApi({
    "GET /students/s1": () => ASHA,
    "GET /students/s1/profile": () => PROFILE,
    "GET /documents/students/s1/photo": () => ({ photo: null }),
    ...extra,
  });
  const router = createMemoryRouter([{ path: "/school/students/:id", element: <StudentDetailPage /> }], { initialEntries: ["/school/students/s1"] });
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

const card = () => screen.findByRole("region", { name: "Profile" });
const row = (list: HTMLElement, label: string) => within(list).getByText(label).closest("li")!;

describe("a student's profile card", () => {
  it("says how complete the record is, ticks what is in and offers Upload and Add for what is not", async () => {
    openPage();
    const profile = await card();
    // Birth certificate and address are in: 2 of the 5 things.
    expect(within(profile).getByRole("img", { name: "Profile 40% complete" })).toBeInTheDocument();
    expect(profile).toHaveTextContent("3 things still to do.");
    expect(profile).toHaveTextContent(/Documents\s*1 of 3/);
    expect(profile).toHaveTextContent(/Details\s*1 of 2/);
    const documents = within(profile).getByRole("list", { name: "Documents" });
    expect(within(row(documents, "Birth certificate")).getByLabelText("Done")).toBeInTheDocument();
    expect(row(documents, "Birth certificate")).toHaveTextContent("By school staff · 30 Nov 2026, 10:30 AM");
    expect(within(row(documents, "Birth certificate")).getByRole("button", { name: "Preview Birth certificate" })).toBeInTheDocument();
    expect(within(row(documents, "Student's Aadhaar card")).getByLabelText("Pending")).toBeInTheDocument();
    expect(within(documents).getByRole("button", { name: "Upload Student's Aadhaar card" })).toBeInTheDocument();
    expect(within(documents).getByRole("button", { name: "Upload Student photo" })).toBeInTheDocument();
    const details = within(profile).getByRole("list", { name: "Details" });
    expect(within(row(details, "Address")).queryByRole("button")).not.toBeInTheDocument();
    expect(within(details).getByRole("button", { name: "Add Category" })).toBeInTheDocument();
  });

  it("uploads a chosen file and shows it received, from the answer (nothing asked again)", async () => {
    const { calls, user } = openPage({ "PUT /students/s1/files/aadhaarCard": () => RECEIVED });
    const profile = await card();
    await user.upload(within(profile).getByLabelText("Choose a file for Student's Aadhaar card"), new File(["%PDF-1.4"], "aadhaar.pdf", { type: "application/pdf" }));
    await waitFor(() => expect(profile).toHaveTextContent(/Documents\s*2 of 3/));
    expect(calls.filter((c) => c.method === "PUT").map((c) => c.path)).toEqual(["/students/s1/files/aadhaarCard"]);
    expect(calls.filter((c) => c.path === "/students/s1/profile")).toHaveLength(1);
  });

  it("removes a file only after asking", async () => {
    const { calls, user } = openPage({ "DELETE /students/s1/files/birthCertificate": () => ({ ...PROFILE, documents: PROFILE.documents.map((d) => ({ ...d, file: null })) }) });
    const profile = await card();
    await user.click(within(profile).getByRole("button", { name: "Remove Birth certificate" }));
    const dialog = await screen.findByRole("dialog", { name: "Remove Birth certificate?" });
    expect(calls.filter((c) => c.method === "DELETE")).toHaveLength(0);
    await user.click(within(dialog).getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(profile).toHaveTextContent(/Documents\s*0 of 3/));
  });

  it("refuses a PDF over 10 MB before sending it", async () => {
    const { calls, user } = openPage();
    const profile = await card();
    const big = new File([new Uint8Array(10 * 1024 * 1024 + 1)], "big.pdf", { type: "application/pdf" });
    await user.upload(within(profile).getByLabelText("Choose a file for Student's Aadhaar card"), big);
    expect(await within(profile).findByRole("alert")).toHaveTextContent("bigger than 10 MB");
    expect(calls.filter((c) => c.method === "PUT")).toHaveLength(0);
  });

  it("lets the school choose its documents list and saves it with one button", async () => {
    const list = { items: [{ key: "birthCertificate", label: "Birth certificate", on: true, custom: false, applies: "all" }] };
    const { calls, user } = openPage({ "GET /students/document-list": () => list, "PUT /students/document-list": () => list });
    await user.click(within(await card()).getByRole("button", { name: "Documents list" }));
    const dialog = await screen.findByRole("dialog", { name: "Documents list" });
    await user.click(await within(dialog).findByRole("checkbox", { name: "Birth certificate" }));
    await user.type(within(dialog).getByRole("textbox", { name: "Name of a new document" }), "Samagra card{Enter}");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(calls.some((c) => c.method === "PUT")).toBe(true));
    const sent = calls.find((c) => c.method === "PUT")?.body as { items: { key: string; label: string; on: boolean }[] };
    expect(sent.items[0]).toEqual({ key: "birthCertificate", label: "Birth certificate", on: false });
    expect(sent.items[1]).toMatchObject({ label: "Samagra card", on: true });
    expect(sent.items[1].key).toMatch(/^d_[a-z0-9]{4,20}$/);
  });

  it("offers the optional back side of a paper once its front is in, and sends it as the back", async () => {
    const { calls, user } = openPage({ "PUT /students/s1/files/birthCertificate": () => PROFILE });
    const documents = within(await card()).getByRole("list", { name: "Documents" });
    expect(row(documents, "Birth certificate (back side)")).toHaveTextContent("Optional");
    // No back row for a paper whose front has not come.
    expect(within(documents).queryByText("Student's Aadhaar card (back side)")).not.toBeInTheDocument();
    await user.upload(within(documents).getByLabelText("Choose a file for Birth certificate (back side)"), new File(["%PDF-1.4"], "back.pdf", { type: "application/pdf" }));
    await waitFor(() => expect(calls.some((c) => c.method === "PUT")).toBe(true));
    expect(calls.find((c) => c.method === "PUT")).toMatchObject({ path: "/students/s1/files/birthCertificate", query: "?side=back" });
  });

  it("asks Are you sure before the desk uploads, saying it is locked after (2026-12-08)", async () => {
    const { calls, user } = openPage({ "GET /requests/mine": () => ({ items: [] }), "PUT /students/s1/files/aadhaarCard": () => RECEIVED }, { role: "receptionist", permissions: ["students.view", "students.add"] });
    const profile = await card();
    await user.upload(within(profile).getByLabelText("Choose a file for Student's Aadhaar card"), new File(["%PDF-1.4"], "aadhaar.pdf", { type: "application/pdf" }));
    const sure = await screen.findByRole("dialog", { name: "Are you sure?" });
    expect(sure).toHaveTextContent("cannot be changed or deleted without the school admin's permission");
    expect(calls.filter((c) => c.method === "PUT")).toHaveLength(0);
    await user.click(within(sure).getByRole("button", { name: "Yes, upload" }));
    await waitFor(() => expect(profile).toHaveTextContent(/Documents\s*2 of 3/));
  });

  it("shows Request in place of Upload again and Remove on a paper given, and sends the reason to the admin", async () => {
    const { calls, user } = openPage(
      { "GET /requests/mine": () => ({ items: [] }), "POST /requests": () => ({ id: "r1", status: "pending" }) },
      { role: "receptionist", permissions: ["students.view", "students.add", "students.edit"] }
    );
    const documents = within(await card()).getByRole("list", { name: "Documents" });
    const birth = row(documents, "Birth certificate");
    await waitFor(() => expect(within(birth).getByRole("button", { name: "Request to change Birth certificate" })).toBeInTheDocument());
    expect(within(birth).queryByRole("button", { name: /Upload Birth certificate again|Remove Birth certificate/ })).not.toBeInTheDocument();
    await user.click(within(birth).getByRole("button", { name: "Request to change Birth certificate" }));
    const dialog = await screen.findByRole("dialog", { name: "Send request to admin" });
    await user.type(within(dialog).getByRole("textbox", { name: "Reason" }), "Wrong child's certificate");
    await user.click(within(dialog).getByRole("button", { name: "Send request" }));
    await waitFor(() => expect(calls.some((c) => c.method === "POST")).toBe(true));
    expect(calls.find((c) => c.method === "POST")?.body).toEqual({ kind: "student_document", targetId: "s1", part: "birthCertificate", reason: "Wrong child's certificate" });
  });

  it("says a request waits, and gives the buttons back once the admin accepts it", async () => {
    const request = (status: string) => ({ id: "r1", kind: "student_document", targetId: "s1", part: "birthCertificate", status, title: "", detail: null, reason: "x", requestedBy: { id: "u1", name: "A", role: "receptionist" }, decidedBy: null, decidedAt: null, note: null, usedAt: null, createdAt: "2026-12-08T05:00:00.000Z" });
    let status = "pending";
    openPage({ "GET /requests/mine": () => ({ items: [request(status)] }) }, { role: "receptionist", permissions: ["students.view", "students.add", "students.edit"] });
    const documents = within(await card()).getByRole("list", { name: "Documents" });
    await waitFor(() => expect(row(documents, "Birth certificate")).toHaveTextContent("Request sent"));
    cleanup();
    for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
    status = "approved";
    openPage({ "GET /requests/mine": () => ({ items: [request(status)] }) }, { role: "receptionist", permissions: ["students.view", "students.add", "students.edit"] });
    const again = within(await card()).getByRole("list", { name: "Documents" });
    await waitFor(() => expect(within(row(again, "Birth certificate")).getByRole("button", { name: "Upload Birth certificate again" })).toBeInTheDocument());
    expect(within(row(again, "Birth certificate")).getByRole("button", { name: "Remove Birth certificate" })).toBeInTheDocument();
  });

  it("is only looked at by someone who may not edit students: no Upload, no Add, no list", async () => {
    openPage({}, { role: "receptionist", permissions: ["students.view"] });
    const profile = await card();
    expect(within(profile).queryByRole("button", { name: /Upload|Add|Documents list/ })).not.toBeInTheDocument();
    expect(within(profile).getByRole("button", { name: "Preview Birth certificate" })).toBeInTheDocument();
  });
});
