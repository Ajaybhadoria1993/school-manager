import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { RouterProvider, createMemoryRouter } from "react-router";
import { ToastProvider } from "../../../components/ui/toast-context";
import { ExamSchedule } from "../../../components/exams/ExamSchedule";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import { yearViewChanged } from "../../../redux/slices/yearViewSlice";
import { fakeApi } from "../../../test/fakeApi";
import ExamsPage from "../Exams";

function open(at = "/school/exam-timetable") {
  const calls = fakeApi({
    "GET /exams": () => ({ items: [], inactive: 0 }),
    "POST /exams": () => ({ id: "new1", name: "Half-Yearly Exam" }),
  });
  const router = createMemoryRouter(
    [
      { path: "/school/exam-timetable", element: <ExamSchedule /> },
      { path: "/school/exams", element: <ExamsPage /> },
    ],
    { initialEntries: [at] }
  );
  render(<Provider store={store}><ToastProvider><RouterProvider router={router} /></ToastProvider></Provider>);
  return { calls, router, user: userEvent.setup() };
}
const where = (r: ReturnType<typeof open>["router"]) => r.state.location.pathname + r.state.location.search;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-06T06:00:00.000Z"));
});
afterEach(() => {
  cleanup();
  for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
  store.dispatch(yearViewChanged(null));
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("opens the window; Cancel closes it and it opens again from the page; Back goes to the timetable", async () => {
  const { router, user } = open();
  await user.click(await screen.findByRole("button", { name: "Schedule exam" }));
  const dialog = await screen.findByRole("dialog", { name: "Schedule exam" });
  await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(where(router)).toBe("/school/exams");
  await user.click(await screen.findByRole("button", { name: "Schedule exam" }));
  await user.click(within(await screen.findByRole("dialog", { name: "Schedule exam" })).getByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  await router.navigate(-1);
  await waitFor(() => expect(where(router)).toBe("/school/exam-timetable"));
});

it("Save goes to the new exam's timetable, and Back does not open the window again", async () => {
  const { calls, router, user } = open();
  await user.click(await screen.findByRole("button", { name: "Schedule exam" }));
  const dialog = await screen.findByRole("dialog", { name: "Schedule exam" });
  await user.click(within(dialog).getByRole("radio", { name: "Half-yearly exam" }));
  await user.click(within(dialog).getByRole("button", { name: "Today" }));
  await user.click(within(dialog).getByRole("button", { name: "Same day" }));
  await user.click(within(dialog).getByRole("button", { name: "Save" }));
  await waitFor(() => expect(where(router)).toBe("/school/exam-timetable?exam=new1"));
  expect(calls.filter((c) => c.method === "POST")).toHaveLength(1);
  await router.navigate(-1);
  await waitFor(() => expect(where(router)).toBe("/school/exam-timetable"));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

it("a year that is over: Go to Exams stays, and the link opens no window", async () => {
  store.dispatch(yearViewChanged("y26"));
  open();
  expect(await screen.findByRole("link", { name: "Go to Exams" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Schedule exam" })).not.toBeInTheDocument();
  cleanup();
  open("/school/exams?schedule=1");
  expect(await screen.findByText("No exams or tests yet")).toBeInTheDocument();
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});
