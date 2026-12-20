import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { RouterProvider, createMemoryRouter } from "react-router";
import ClassWorkPage from "../ClassWorkPage";
import PhoneUploadPage from "../../phoneUpload/PhoneUploadPage";
import { ToastProvider } from "../../../components/ui/toast-context";
import { allApiSlices } from "../../../redux/api/apiRoot";
import { sessionStarted, signedOut } from "../../../redux/slices/authSlice";
import store from "../../../redux/store";
import { fakeApi, type Call, type Handler } from "../../../test/fakeApi";
import { diaryForm, prepareDiaryFile } from "../../../utils/diaryFiles";
import { todayInIndia } from "../../../utils/students";
import type { DiaryDay } from "../../../types";

const today = todayInIndia();
const FIVE_A = { classId: "c5", sectionId: "c5-A", label: "Class 5 - A", isClassTeacher: false, subjects: [{ id: "maths", name: "Mathematics" }] };
const day = (files?: NonNullable<DiaryDay["subjects"][number]["entry"]>["files"]): DiaryDay => ({
  classId: "c5",
  sectionId: "c5-A",
  label: "Class 5 - A",
  date: today,
  subjects: [
    {
      subjectId: "maths",
      subjectName: "Mathematics",
      canWrite: true,
      chapters: [],
      editsLeft: 2,
      locked: false,
      entry: files ? { taught: "", homework: "", chapterId: null, writtenBy: { name: "Meena Singh", role: "teacher" }, writtenAt: "2026-12-06T05:02:00.000Z", editedAt: "2026-12-06T05:02:00.000Z", files } : null,
    },
  ],
});
const SAVED = [{ id: "f1", part: "homework" as const, name: "page.jpg", contentType: "image/jpeg", size: 100 }];
const picture = () => new File(["a page"], "page.jpg", { type: "image/jpeg" });
const bytes = () => new Response(new Blob(["a page"], { type: "image/jpeg" }), { status: 200, headers: { "Content-Type": "image/jpeg" } });

function openPage(extra: Record<string, Handler> = {}) {
  store.dispatch(
    sessionStarted({
      user: { id: "u2", name: "Meena Singh", email: null, username: "meena", role: "teacher", tenantId: "t1", emailVerifiedAt: null },
      tenant: { id: "t1", name: "Sunrise Public School", approvalStatus: "approved", isActive: true },
    } as never)
  );
  const calls = fakeApi({
    "GET /classroom/my-classes": () => ({ items: [FIVE_A] }),
    "GET /classroom/diary": () => day(),
    "PUT /classroom/diary": () => day(SAVED),
    "POST /phone-uploads": () => ({ id: "p1", link: "a".repeat(64), expiresInSeconds: 600 }),
    "GET /phone-uploads/p1": () => ({ status: "waiting", expiresInSeconds: 600, file: null }),
    "DELETE /phone-uploads/p1": () => ({ id: "p1" }),
    ...extra,
  });
  const router = createMemoryRouter([{ path: "/class-work/:classId", element: <ClassWorkPage /> }], { initialEntries: ["/class-work/c5?section=c5-A"] });
  render(
    <Provider store={store}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </Provider>
  );
  return { calls, user: userEvent.setup() };
}

async function openWrite(user: ReturnType<typeof userEvent.setup>) {
  // "Write", or "Change" once something is written: the button's name is "Write Mathematics" both ways.
  await user.click(await screen.findByRole("button", { name: "Write Mathematics" }));
}
const form = () => screen.findByRole("dialog", { name: "Mathematics, Class 5 - A" });
const writes = (calls: Call[]) => calls.filter((c) => c.method === "PUT");

afterEach(() => {
  cleanup();
  for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
  store.dispatch(signedOut());
  vi.unstubAllGlobals();
  window.location.hash = "";
});

describe("a photo of the class work or homework", () => {
  it("chosen from the computer, it waits in the window and goes with Save, with nothing typed", async () => {
    const { calls, user } = openPage();
    await openWrite(user);
    await user.click(within(await form()).getByRole("button", { name: "Add homework photo" }));
    const picker = await screen.findByRole("dialog", { name: "Homework photo" });
    expect(within(picker).getByRole("button", { name: "Take a photo" })).toBeInTheDocument();
    await user.upload(within(picker).getByLabelText("Choose a photo or PDF"), picture());

    const dialog = await form();
    expect(within(dialog).getByRole("button", { name: "Remove homework photo 1" })).toBeInTheDocument();
    // Nothing has been sent yet.
    expect(writes(calls)).toHaveLength(0);
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await user.click(within(await screen.findByRole("dialog", { name: /Save this|Save once|last change/ })).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(writes(calls)[0].body).toBe("(a file)");
    expect(await screen.findByRole("dialog", { name: "Diary saved" })).toBeInTheDocument();
  });

  it("Scan from phone: a QR code is shown, and what the phone sends lands in the window", async () => {
    const { calls, user } = openPage({
      "GET /phone-uploads/p1": () => ({ status: "uploaded", expiresInSeconds: 590, file: { name: "from-phone.jpg", contentType: "image/jpeg", size: 6 } }),
      "GET /phone-uploads/p1/file": bytes,
    });
    await openWrite(user);
    await user.click(within(await form()).getByRole("button", { name: "Add class work photo" }));
    expect(await screen.findByRole("button", { name: "Remove class work photo 1" })).toBeInTheDocument();
    await waitFor(() => expect(calls.some((c) => c.method === "DELETE" && c.path === "/phone-uploads/p1")).toBe(true));
  });

  it("the window shows the QR code while it waits for the phone", async () => {
    const { user } = openPage();
    await openWrite(user);
    await user.click(within(await form()).getByRole("button", { name: "Add homework photo" }));
    const picker = await screen.findByRole("dialog", { name: "Homework photo" });
    expect(await within(picker).findByRole("img", { name: "QR code to open the uploader on your phone" })).toBeInTheDocument();
    expect(picker).toHaveTextContent("Expires in");
    // Back keeps the window and what was typed.
    await user.click(within(picker).getByRole("button", { name: "Back" }));
    expect(await form()).toBeInTheDocument();
  });

  it("a day whose homework is over (2026-12-08): class work is written, the homework box and its photos are closed", async () => {
    const closed = (): DiaryDay => {
      const d = day(SAVED);
      return { ...d, subjects: d.subjects.map((x) => ({ ...x, homeworkOpen: false })) };
    };
    const { user } = openPage({ "GET /classroom/diary": closed, "GET /requests/mine": () => ({ items: [] }) });
    await openWrite(user);
    const dialog = await form();
    expect(within(dialog).getByLabelText(/^Homework/)).toBeDisabled();
    expect(within(dialog).getByLabelText(/^Class work/)).not.toBeDisabled();
    expect(within(dialog).getByText(/Homework is given on the day, or before the next school day/)).toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: "Add homework photo" })).toBeNull();
    expect(within(dialog).queryByRole("button", { name: /Request to change the homework photo/ })).toBeNull();
    expect(within(dialog).getByRole("button", { name: "Add class work photo" })).toBeInTheDocument();
  });

  it("a saved photo is locked for the teacher (2026-12-08): Request in place of Remove", async () => {
    const { calls, user } = openPage({ "GET /classroom/diary": () => day(SAVED), "GET /requests/mine": () => ({ items: [] }), "POST /requests": () => ({ id: "r1", status: "pending" }) });
    await openWrite(user);
    const dialog = await form();
    expect(within(dialog).queryByRole("button", { name: "Remove homework photo 1" })).toBeNull();
    await user.click(within(dialog).getByRole("button", { name: "Request to change the homework photo" }));
    const ask = await screen.findByRole("dialog", { name: /Send request to admin/ });
    await user.type(within(ask).getByLabelText("Reason"), "Wrong page");
    await user.click(within(ask).getByRole("button", { name: "Send request" }));
    await waitFor(() => expect(calls.find((c) => c.method === "POST" && c.path === "/requests")?.body).toMatchObject({ kind: "diary_photo", targetId: "f1", part: "photo", reason: "Wrong page" }));
  });

  it("a saved photo opens on a click, and can be taken off once the admin accepts the request", async () => {
    const approved = { id: "r1", kind: "diary_photo", targetId: "f1", part: "photo", status: "approved", title: "Homework photo", detail: "", reason: "x", requestedBy: { userId: "u2", name: "Meena Singh", role: "teacher" }, decidedBy: null, decidedAt: null, note: null, createdAt: "2026-12-08T05:00:00.000Z" };
    const { calls, user } = openPage({ "GET /classroom/diary": () => day(SAVED), "GET /classroom/diary/files/f1": bytes, "GET /requests/mine": () => ({ items: [approved] }) });
    const card = await screen.findByRole("article", { name: "Mathematics" });
    // Not asked for until opened.
    expect(calls.some((c) => c.path.includes("/files/"))).toBe(false);
    await user.click(within(card).getByRole("button", { name: "Preview Mathematics" }));
    const viewer = await screen.findByRole("dialog", { name: "Class 5 - A · Mathematics" });
    expect(await within(viewer).findByRole("img", { name: "page.jpg" })).toBeInTheDocument();
    await user.click(within(viewer).getByRole("button", { name: /close/i }));

    await openWrite(user);
    const dialog = await form();
    await user.click(within(dialog).getByRole("button", { name: "Remove homework photo 1" }));
    await user.type(within(dialog).getByLabelText(/^Homework/), "Page 42");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await user.click(within(await screen.findByRole("dialog", { name: /Save this|Save once|last change/ })).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
  });
});

describe("the phone's page", () => {
  const phone = (handlers: Record<string, Handler>) => {
    window.location.hash = "a".repeat(64);
    const calls = fakeApi(handlers);
    const router = createMemoryRouter([{ path: "/phone-upload", element: <PhoneUploadPage /> }], { initialEntries: ["/phone-upload"] });
    render(
      <Provider store={store}>
        <RouterProvider router={router} />
      </Provider>
    );
    return { calls, user: userEvent.setup() };
  };

  it("choose a picture and send it to the computer, without signing in", async () => {
    const { calls, user } = phone({
      "GET /phone-uploads/phone": () => ({ status: "waiting", schoolName: "Sunrise Public School", expiresInSeconds: 500 }),
      "POST /phone-uploads/phone": () => ({ status: "uploaded" }),
    });
    expect(await screen.findByText("Sunrise Public School")).toBeInTheDocument();
    await user.upload(screen.getByLabelText("Choose from phone"), picture());
    await user.click(await screen.findByRole("button", { name: "Send to computer" }));
    expect(await screen.findByText("Sent. See your computer.")).toBeInTheDocument();
    expect(calls.filter((c) => c.method === "POST")).toHaveLength(1);
  });

  it("says a dead code is dead", async () => {
    phone({
      "GET /phone-uploads/phone": () =>
        new Response(JSON.stringify({ success: false, message: "This code has expired. Scan the new QR code on the computer.", code: "PHONE_LINK_GONE" }), { status: 404, headers: { "Content-Type": "application/json" } }),
    });
    expect(await screen.findByText(/This code has expired/)).toBeInTheDocument();
    expect(screen.queryByLabelText("Choose from phone")).not.toBeInTheDocument();
  });
});

describe("a chosen file", () => {
  it("is a picture or a small PDF, nothing else", async () => {
    await expect(prepareDiaryFile(new File(["words"], "a.txt", { type: "text/plain" }))).rejects.toThrow("Only a JPG, PNG, WebP or PDF file can be attached.");
    await expect(prepareDiaryFile(new File([new Uint8Array(10 * 1024 * 1024 + 1)], "a.pdf", { type: "application/pdf" }))).rejects.toThrow("bigger than 10 MB");
    expect((await prepareDiaryFile(picture())).name).toBe("page.jpg");
  });

  it("goes with the words as one form", () => {
    const body = diaryForm({ subjectId: "maths" }, { taught: [], homework: [picture()] }, ["f1"]);
    expect(JSON.parse(String(body.get("data")))).toEqual({ subjectId: "maths", removeFileIds: ["f1"] });
    expect(body.getAll("homeworkFiles")).toHaveLength(1);
    expect(body.getAll("taughtFiles")).toHaveLength(0);
  });
});
