import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { RouterProvider, createMemoryRouter } from "react-router";
import { ToastProvider } from "../../../components/ui/toast-context";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import { yearViewChanged } from "../../../redux/slices/yearViewSlice";
import { fakeApi, type Call, type Handler } from "../../../test/fakeApi";
import { MEENA as MEENA_ROW, letter, overview, person } from "../../../test/letters";
import { signInAs, signOut } from "../../../test/session";
import type { NewLetter, UserRole } from "../../../types";
import { todayInIndia } from "../../../utils/students";
import LettersPage from "../Letters";

function openPage(extra: Record<string, Handler> = {}, who: { role?: UserRole; permissions?: string[] } = {}, at = "/letters") {
  signInAs(who.role ?? "school_admin", who.permissions);
  const calls = fakeApi({
    "GET /letters": () => overview(),
    "GET /letters/l-rita": () => letter(),
    ...extra,
  });
  const router = createMemoryRouter([{ path: "/letters", element: <LettersPage /> }], { initialEntries: [at] });
  render(
    <Provider store={store}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </Provider>
  );
  return { calls, user: userEvent.setup(), router };
}

afterEach(() => {
  cleanup();
  for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
  signOut();
  vi.unstubAllGlobals();
});

const writes = (calls: Call[]) => calls.filter((c) => c.method !== "GET");
const rowOf = async (name: string) => (await screen.findByText(name)).closest("tr")!;
const names = () =>
  within(screen.getByRole("table"))
    .getAllByRole("row")
    .slice(1)
    .map((r) => within(r).getAllByRole("rowheader")[0].querySelector("[data-name]")!.textContent);
const letterBox = () => screen.getByRole("textbox", { name: /^Letter/ }) as HTMLTextAreaElement;
const refused = (status: number, message: string, code: string, details: object[] = []) => () =>
  new Response(JSON.stringify({ success: false, message, code, details }), { status, headers: { "Content-Type": "application/json" } });

describe("the Letters page: everyone and their letters", () => {
  it("lists teachers and staff with which letters they have, in one request", async () => {
    const { calls } = openPage();
    const meena = await rowOf("Meena Singh");
    expect(meena).toHaveTextContent("PGT Mathematics");
    expect(meena).toHaveTextContent("Not given");
    expect(within(meena).getByRole("button", { name: "Make joining letter for Meena Singh" })).toBeInTheDocument();
    // Someone who works here has no experience letter to make.
    expect(within(meena).queryByRole("button", { name: /experience letter/ })).not.toBeInTheDocument();

    const rita = await rowOf("Rita Das");
    expect(rita).toHaveTextContent("Given");
    expect(rita).toHaveTextContent("15 Jun 2026");
    expect(within(rita).getByRole("button", { name: "View joining letter of Rita Das" })).toBeInTheDocument();

    const dev = await rowOf("Dev Patel");
    expect(dev).toHaveTextContent("Left");
    expect(within(dev).getByRole("button", { name: "Make experience letter for Dev Patel" })).toBeInTheDocument();
    expect(within(dev).queryByRole("button", { name: "Make joining letter for Dev Patel" })).not.toBeInTheDocument();
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual(["GET /letters"]);
  });

  it("shows teachers, staff or all; a staff member who teaches is under both; search and who is still without a letter", async () => {
    const { user } = openPage();
    await rowOf("Meena Singh");
    expect(names()).toEqual(["Meena Singh", "Neha Joshi", "Rita Das", "Dev Patel"]);
    await user.click(screen.getByRole("tab", { name: /Teachers/ }));
    expect(names()).toEqual(["Meena Singh", "Neha Joshi", "Dev Patel"]);
    await user.click(screen.getByRole("tab", { name: /Staff/ }));
    expect(names()).toEqual(["Neha Joshi", "Rita Das"]);
    await user.click(screen.getByRole("tab", { name: /All/ }));
    await user.type(screen.getByRole("textbox", { name: "Search by name" }), "das");
    expect(names()).toEqual(["Rita Das"]);
    await user.clear(screen.getByRole("textbox", { name: "Search by name" }));
    await user.click(screen.getByRole("button", { name: /All letters/ }));
    await user.click(await screen.findByRole("option", { name: "Joining letter not given" }));
    // Those who work here and have none (a person who left is not waiting for one).
    expect(names()).toEqual(["Meena Singh", "Neha Joshi"]);
  });

  it("while a year that is over is open, letters are only looked at", async () => {
    store.dispatch(yearViewChanged("old-year"));
    const { user } = openPage();
    await rowOf("Meena Singh");
    expect(screen.queryByRole("button", { name: /^Make / })).not.toBeInTheDocument();
    await user.click(within(await rowOf("Rita Das")).getByRole("button", { name: "View joining letter of Rita Das" }));
    await screen.findByRole("article");
    expect(screen.queryByRole("button", { name: "Cancel letter" })).not.toBeInTheDocument();
    store.dispatch(yearViewChanged(null));
  });

  it("shows who has an experience letter, and who left without one", async () => {
    const given = person({ key: "t:old", id: "old", name: "Old Hand", working: false, experience: { id: "l-old", number: "EL/2026-2027/0001", issuedOn: "2026-06-15" } });
    const { user } = openPage({ "GET /letters": () => overview([MEENA_ROW, given, person({ key: "t:gone", id: "gone", name: "Gone Without", working: false })]) });
    await rowOf("Old Hand");
    const show = async (option: string) => {
      await user.click(screen.getByRole("button", { name: /Which letters/ }));
      await user.click(await screen.findByRole("option", { name: option }));
    };
    await show("Experience letter given");
    expect(names()).toEqual(["Old Hand"]);
    // Those who left and have none (a person working here is not waiting for one).
    await show("Experience letter not given");
    expect(names()).toEqual(["Gone Without"]);
  });

  it("someone who may only see the letters gets no buttons to make one", async () => {
    openPage({}, { role: "receptionist", permissions: ["letters.view"] });
    const meena = await rowOf("Meena Singh");
    expect(meena).toHaveTextContent("Not given");
    expect(screen.queryByRole("button", { name: /^Make / })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "View joining letter of Rita Das" })).toBeInTheDocument();
  });
});

describe("making a joining letter", () => {
  it("starts from the selected template, fills it as the boxes are written, and sends it", async () => {
    const made = letter({ id: "l-meena", number: "JL/2026-2027/0002", body: "Dear Meena Singh,", person: { type: "teacher", id: "meena", name: "Meena Singh" } });
    const { calls, user } = openPage({ "POST /letters/people/teacher/meena": () => made, "GET /letters/l-meena": () => made });
    await user.click(within(await rowOf("Meena Singh")).getByRole("button", { name: "Make joining letter for Meena Singh" }));

    expect(screen.getByRole("dialog")).toHaveTextContent("Appointment letter");
    expect(screen.getByRole("textbox", { name: /^Post/ })).toHaveValue("PGT Mathematics");
    expect(letterBox().value).toBe("Dear Meena Singh,\n\nWe appoint you as PGT Mathematics at Sunrise Public School from 1 April 2026.");

    await user.type(screen.getByRole("textbox", { name: /^Salary/ }), "Rs. 25,000 per month");
    await user.type(screen.getByRole("textbox", { name: /^School timing/ }), "8 AM to 2 PM");
    expect(letterBox().value).toContain("Salary: Rs. 25,000 per month\nSchool timing: 8 AM to 2 PM");

    await user.click(screen.getByRole("button", { name: "Send letter" }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(writes(calls)[0].body as NewLetter).toEqual({
      kind: "joining",
      post: "PGT Mathematics",
      joiningDate: "2026-04-01",
      salary: "Rs. 25,000 per month",
      probation: "",
      timing: "8 AM to 2 PM",
      body: ["Dear Meena Singh,", "", "We appoint you as PGT Mathematics at Sunrise Public School from 1 April 2026.", "", "Salary: Rs. 25,000 per month", "School timing: 8 AM to 2 PM"].join("\n"),
    });
    // The letter made is shown, to download.
    expect(await screen.findByRole("article", { name: "Joining letter JL/2026-2027/0002" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Download / Print" })).toBeInTheDocument();
  });

  it("keeps what the person wrote in the letter, and can start again from the template", async () => {
    const { user } = openPage();
    await user.click(within(await rowOf("Meena Singh")).getByRole("button", { name: "Make joining letter for Meena Singh" }));
    await user.clear(letterBox());
    await user.type(letterBox(), "My own words.");
    await user.type(screen.getByRole("textbox", { name: /^Salary/ }), "Rs. 20,000");
    expect(letterBox()).toHaveValue("My own words.");
    await user.click(screen.getByRole("button", { name: "Fill again from the template" }));
    expect(letterBox().value).toContain("Salary: Rs. 20,000");
    expect(screen.queryByRole("button", { name: "Fill again from the template" })).not.toBeInTheDocument();
  });

  it("is 'Make letter' for a person with no login, and says what is missing before anything is sent", async () => {
    const { calls, user } = openPage({ "GET /letters": () => overview([person({ joiningDate: null, hasLogin: false })]) });
    await user.click(within(await rowOf("Meena Singh")).getByRole("button", { name: "Make joining letter for Meena Singh" }));
    expect(letterBox().value).toContain("from {joining date}.");
    await user.clear(screen.getByRole("textbox", { name: /^Post/ }));
    await user.click(screen.getByRole("button", { name: "Make letter" }));
    expect(screen.getByText("Enter the post")).toBeInTheDocument();
    expect(screen.getByText("Enter the joining date")).toBeInTheDocument();
    expect(writes(calls)).toHaveLength(0);
  });

  it("shows what the server says", async () => {
    const { user } = openPage({ "POST /letters/people/teacher/meena": refused(409, "This person already has a joining letter. Cancel it first to make a new one.", "LETTER_EXISTS") });
    await user.click(within(await rowOf("Meena Singh")).getByRole("button", { name: "Make joining letter for Meena Singh" }));
    await user.click(screen.getByRole("button", { name: "Send letter" }));
    expect(await screen.findByText(/already has a joining letter/)).toBeInTheDocument();
  });
});

describe("making an experience letter", () => {
  it("asks only the last working day (today to start with), and has no salary", async () => {
    const made = letter({ id: "l-dev", kind: "experience", number: "EL/2026-2027/0001", person: { type: "teacher", id: "dev", name: "Dev Patel" } });
    const { calls, user } = openPage({ "POST /letters/people/teacher/dev": () => made, "GET /letters/l-dev": () => made });
    await user.click(within(await rowOf("Dev Patel")).getByRole("button", { name: "Make experience letter for Dev Patel" }));
    expect(screen.queryByRole("textbox", { name: /^Salary/ })).not.toBeInTheDocument();
    expect(letterBox().value).toContain("Dev Patel worked at Sunrise Public School as TGT English from 1 April 2024 to ");
    await user.click(screen.getByRole("button", { name: "Make letter" }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(writes(calls)[0].body).toMatchObject({ kind: "experience", joiningDate: "2024-04-01", lastDay: todayInIndia() });
    expect(writes(calls)[0].body).not.toHaveProperty("salary");
  });
});

describe("coming from a teacher who left", () => {
  it("opens their experience letter to make, by their teacher record (a staff member who teaches too)", async () => {
    const neha = person({ key: "s:neha", type: "staff", id: "neha", teacherId: "t-neha", name: "Neha Joshi", alsoTeaches: true, working: false });
    const { router, user } = openPage({ "GET /letters": () => overview([MEENA_ROW, neha]) }, {}, "/letters?experience=t-neha");
    const dialog = await screen.findByRole("dialog", { name: "Experience letter for Neha Joshi" });
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    // The address forgets it, so a reload does not open it again.
    expect(router.state.location.search).toBe("");
  });

  it("opens the letter itself when it was already made, and nothing for someone still working here", async () => {
    const dev = person({ key: "t:dev", id: "dev", teacherId: "dev", name: "Dev Patel", working: false, experience: { id: "l-rita", number: "EL/2026-2027/0001", issuedOn: "2026-06-15" } });
    openPage({ "GET /letters": () => overview([dev]) }, {}, "/letters?experience=dev");
    expect(await screen.findByRole("article")).toBeInTheDocument();
    cleanup();
    for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
    openPage({}, {}, "/letters?experience=meena");
    await screen.findByText("Meena Singh");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("a letter that was made", () => {
  it("opens with the school's header and the principal's name, and can be cancelled with a reason", async () => {
    const { calls, user } = openPage({ "POST /letters/l-rita/cancel": () => letter({ status: "cancelled", cancelReason: "Wrong salary" }) });
    await user.click(within(await rowOf("Rita Das")).getByRole("button", { name: "View joining letter of Rita Das" }));
    const sheet = await screen.findByRole("article", { name: "Joining letter JL/2026-2027/0001" });
    expect(sheet).toHaveTextContent("Sunrise Public School");
    expect(sheet).toHaveTextContent("12 MG Road, Bhopal");
    expect(sheet).toHaveTextContent("We appoint you.");
    expect(sheet).toHaveTextContent("R. K. Sharma");

    await user.click(screen.getByRole("button", { name: "Cancel letter" }));
    await user.click(screen.getByRole("button", { name: "Cancel the letter" }));
    expect(screen.getByText("Write why it is cancelled")).toBeInTheDocument();
    await user.type(screen.getByRole("textbox", { name: /^Why is it cancelled/ }), "Wrong salary");
    await user.click(screen.getByRole("button", { name: "Cancel the letter" }));
    await waitFor(() => expect(writes(calls)).toEqual([expect.objectContaining({ path: "/letters/l-rita/cancel", body: { reason: "Wrong salary" } })]));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("cannot be cancelled by someone who may only see", async () => {
    const { user } = openPage({}, { role: "receptionist", permissions: ["letters.view"] });
    await user.click(within(await rowOf("Rita Das")).getByRole("button", { name: "View joining letter of Rita Das" }));
    await screen.findByRole("article");
    expect(screen.queryByRole("button", { name: "Cancel letter" })).not.toBeInTheDocument();
  });
});
