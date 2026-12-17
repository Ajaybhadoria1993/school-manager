/// <reference types="node" />
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { RouterProvider, createMemoryRouter } from "react-router";
import { authApi } from "../../../redux/api/authApi";
import store from "../../../redux/store";
import { authChecked, signedOut } from "../../../redux/slices/authSlice";
import { fakeApi, type Call } from "../../../test/fakeApi";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import LoginPage from "../Login";

// The sign-in page's geometry is written in the stylesheet: it is read as text (a window with a size is not available here).
const css = readFileSync(resolve(process.cwd(), "src/index.css"), "utf8");

const SESSION = (over: object = {}) => ({
  user: { id: "u1", name: "Meena Singh", email: null, username: "meena.singh", role: "teacher", tenantId: "t1", emailVerifiedAt: null, ...over },
  tenant: { id: "t1", name: "Sunrise Public School", approvalStatus: "approved", isActive: true },
  accessToken: "access",
  refreshToken: "refresh",
  token: "access",
});

function openPage(handlers: Record<string, () => unknown> = {}) {
  const calls = fakeApi({ "POST /auth/login": () => SESSION(), ...handlers });
  const router = createMemoryRouter(
    [
      { path: "/login", element: <LoginPage /> },
      { path: "/dashboard", element: <p>The dashboard</p> },
    ],
    { initialEntries: ["/login"] }
  );
  render(
    <Provider store={store}>
      <RouterProvider router={router} />
    </Provider>
  );
  return { calls, user: userEvent.setup(), router };
}

beforeEach(() => {
  store.dispatch(signedOut());
  store.dispatch(authChecked());
});

afterEach(() => {
  cleanup();
  store.dispatch(authApi.util.resetApiState());
  store.dispatch(signedOut());
  vi.unstubAllGlobals();
  document.cookie.split(";").forEach((c) => (document.cookie = `${c.split("=")[0]}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/`));
});

const writes = (calls: Call[]) => calls.filter((c) => c.method !== "GET");

describe("waiting while signing in", () => {
  it("shows the EduCentrex cap and book over the page until the answer comes, as the app does", async () => {
    let answer = () => {};
    const waiting = new Promise<void>((done) => (answer = done));
    const { user } = openPage({ "POST /auth/login": async () => (await waiting, SESSION()) });
    expect(screen.queryByRole("status", { name: "Signing in" })).not.toBeInTheDocument();
    await user.type(await screen.findByPlaceholderText("Email or username"), "meena.singh");
    await user.type(screen.getByPlaceholderText("Password"), "School@123");
    await user.click(screen.getByRole("button", { name: /^Login$|Sign in|Log in/i }));
    const loader = await screen.findByRole("status", { name: "Signing in" });
    expect(loader.querySelector("img")).toHaveAttribute("src", "/brand/loading.svg");
    // Over the whole page, not only the form's round card (which would hold a fixed box inside itself).
    expect(loader.closest("main")).toBeNull();
    answer();
    expect(await screen.findByText("The dashboard")).toBeInTheDocument();
  });
});

describe("The sign-in page's look (the school's new picture, the form in its circle)", () => {
  it("is the form in the picture's circle: the picture is decoration, the form is one round `main` with the words of the design", async () => {
    openPage();
    expect(await screen.findByRole("heading", { name: "Login to Your Account", level: 1 })).toBeInTheDocument();
    expect(screen.getByText("Access your dashboard and explore more")).toBeInTheDocument();
    // The new picture has the logo in it, so the round form has none; a small screen (no circle) keeps the logo in the card.
    expect(screen.getByRole("img", { name: "EduCentrex" })).toHaveAttribute("src", "/images/educentrex_logo.png");
    expect(screen.queryByRole("link", { name: "EduCentrex home" })).not.toBeInTheDocument();
    expect(document.querySelector('img[src="/brand/logo-mark.svg"]')).toBeNull();
    const picture = document.querySelector<HTMLImageElement>('img[src="/images/School%20Login.webp"]');
    expect(picture).not.toBeNull();
    expect(picture).toHaveAttribute("alt", "");
    // The old picture is not used any more.
    expect(document.querySelector('img[src="/images/School%20Login.png"]')).toBeNull();
    const card = screen.getByRole("heading", { name: "Login to Your Account" }).closest("main");
    expect(card?.className).toContain("login-main");
    expect(card?.closest(".login-page")).not.toBeNull();
    expect(card?.querySelector(".login-content")).not.toBeNull();
  });

  it("fits the picture to the window by its own rule (a squeeze or stretch of 5% at most, then a trim), not by a plain stretch, cover or contain; no blur, no fading edges, no margins", async () => {
    openPage();
    await screen.findByRole("heading", { name: "Login to Your Account" });
    const copies = [...document.querySelectorAll<HTMLImageElement>('img[src="/images/School%20Login.webp"]')];
    expect(copies).toHaveLength(1);
    // The size and place come from `.login-picture` in index.css (a 15% stretch made the faces look pulled wide).
    expect(copies[0].className).toContain("login-picture");
    expect(copies[0].className).not.toMatch(/object-fill|object-cover|object-contain|size-full/);
    expect(copies[0].className).not.toMatch(/blur|mask|scale-/);
    expect(copies[0]).toHaveAttribute("alt", "");
    // Its own size, so the browser knows the shape before it has loaded.
    expect(copies[0]).toHaveAttribute("width", "2944");
    expect(copies[0]).toHaveAttribute("height", "1400");
    // Nothing narrows the page to a box of its own (the margins of the earlier stage are gone).
    expect(document.querySelector(".login-stage")).toBeNull();
  });

  it("puts the round form on the picture's circle by the picture's own numbers (2944 x 1400, the circle at 76.75% across and half way down), so it stays in the circle however the window is shaped", () => {
    // The geometry lives in index.css; a window is not available here, so what is checked is that it is written from the picture's own size.
    expect(css).toContain("calc(2944 / 1400)");
    expect(css).toMatch(/--cx:[^;]*0\.7675/);
    expect(css).toMatch(/--cy:[^;]*0\.5/);
    expect(css).toMatch(/\.login-main\s*\{[^}]*border-radius:\s*9999px/);
    // A circle only where there is room for one: a laptop's window, also a small one; a phone or an upright window gets the card.
    expect(css).toMatch(/@media \(min-width: 1024px\) and \(min-height: 560px\) and \(min-aspect-ratio: 19\/10\)/);
  });

  it("fills the window with the picture as it is (no sky above it), and drops the picture when the window is not wide enough for its ring", () => {
    expect(css).toContain("--Hd: max(100dvh, calc(100vw / (1.05 * var(--R))));");
    expect(css).toContain("--Wd: 100vw;");
    expect(css).toContain("--cx: calc(var(--Wd) * 0.7675);");
    expect(css).not.toMatch(/--gap\b[^;]*100dvh/);
    expect(css).not.toContain("mask-image: linear-gradient(180deg, transparent");
  });

  it("on a small screen has no picture, only a sky-blue gradient that never ends in white, and the card in the middle", async () => {
    expect(css).toMatch(/\n\.login-picture\s*\{\s*display: none;\s*\}/);
    // Sky blue all the way down: a white end showed as an empty strip under the card on a phone.
    const bg = css.match(/\n\.login-page\s*\{\s*(?:\/\*[\s\S]*?\*\/\s*)?background: (linear-gradient\(180deg,[^;]*\));/);
    expect(bg).not.toBeNull();
    expect(bg![1]).not.toMatch(/#fff/i);
    openPage();
    const card = (await screen.findByRole("heading", { name: "Login to Your Account" })).closest("main");
    expect(card?.parentElement?.className).not.toMatch(/justify-end/);
  });

  it("makes the circle bigger than the picture's ring in a short window, so the form stays readable and is not shrunk into it", () => {
    expect(css).toContain("--Df: min(max(calc(var(--Hd) * 0.662), min(calc(var(--Hd) * 0.9), 33rem)), 36rem, 45vw, calc(2 * (100dvh - var(--cy)) - 1rem));");
    // A short window has no room for the line under the title of the sign-in and sign-up pages.
    expect(css).toMatch(/max-height: 760px\)[^{]*\{\s*\.login-main \.login-subtitle--extra\s*\{\s*display: none;/);
  });

  it("sizes the form by the height of the screen (a window on a laptop is not tall), so it never fills it", async () => {
    openPage();
    const card = (await screen.findByRole("heading", { name: "Login to Your Account" })).closest("main");
    expect(card?.closest(".login-card")).not.toBeNull();
    // The form takes its sizes from the variables the screen's height sets.
    expect(card?.className).toContain("var(--lp-pt)");
    expect(screen.getByRole("button", { name: "Login" }).className).toContain("var(--lp-btn)");
    expect(screen.getByLabelText("Email or username").className).toContain("var(--lp-field)");
    expect(screen.getByLabelText("Password").className).toContain("var(--lp-field)");
  });

  it("has the boxes the design has, with the words of the sign-in the school already used", async () => {
    openPage();
    expect(await screen.findByPlaceholderText("Email or username")).toBe(screen.getByLabelText("Email or username"));
    expect(screen.getByPlaceholderText("Password")).toBe(screen.getByLabelText("Password"));
    expect(screen.getByRole("checkbox", { name: "Remember me" })).not.toBeChecked();
    expect(screen.getByRole("link", { name: "Forgot password?" })).toHaveAttribute("href", "/forgot-password");
    expect(screen.getByRole("button", { name: "Login" })).toBeDisabled();
  });

  it("the way to a new school is here now (there is no landing page): Register your school leads to the sign-up", async () => {
    openPage();
    expect(await screen.findByRole("link", { name: "Register your school" })).toHaveAttribute("href", "/signup");
  });

  it("offers no Login as Student: students have no login of their own", async () => {
    openPage();
    await screen.findByRole("heading", { name: "Login to Your Account" });
    expect(screen.queryByText(/login as student/i)).not.toBeInTheDocument();
  });

  it("shows the reason a person was sent back here", async () => {
    fakeApi({});
    const router = createMemoryRouter([{ path: "/login", element: <LoginPage /> }], { initialEntries: ["/login?reason=expired"] });
    render(
      <Provider store={store}>
        <RouterProvider router={router} />
      </Provider>
    );
    expect(await screen.findByRole("status")).toHaveTextContent("Your session has expired. Please sign in again.");
    // The reason takes the place of the line under the title, so the form still fits its circle.
    expect(screen.queryByText("Access your dashboard and explore more")).not.toBeInTheDocument();
  });

  it("says a login was reset by the school (2026-12-01)", async () => {
    fakeApi({});
    const router = createMemoryRouter([{ path: "/login", element: <LoginPage /> }], { initialEntries: ["/login?reason=reset"] });
    render(
      <Provider store={store}>
        <RouterProvider router={router} />
      </Provider>
    );
    expect(await screen.findByRole("status")).toHaveTextContent("Your school reset this login. Set a new password from the invitation email.");
  });

  it("never scrolls inside the circle (2026-12-01): a form too tall for it is shown smaller", () => {
    expect(css).not.toMatch(/\.login-content\s*\{[^}]*overflow-y:\s*auto/);
    expect(css).toMatch(/\.login-main\s*\{[^}]*--lp-fit:\s*0\.9/);
    // No second kind of frame: every screen of the family is the circle.
    expect(css).not.toContain("login-main--tall");
  });
});

describe("Sign in: email or username", () => {
  it("asks for an email or a username in one box", async () => {
    openPage();
    expect(await screen.findByLabelText("Email or username")).toBeInTheDocument();
    expect(screen.getByLabelText("Email or username")).toHaveAttribute("type", "text");
    expect(screen.getByLabelText("Email or username")).toHaveAttribute("autocomplete", "username");
  });

  it("signs a teacher in with a username, in one request, and opens the dashboard", async () => {
    const { calls, user, router } = openPage();
    await user.type(await screen.findByLabelText("Email or username"), " Meena.Singh ");
    await user.type(screen.getByLabelText("Password"), "Sch00l@Teach1");
    await user.click(screen.getByRole("button", { name: "Login" }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(writes(calls)[0]).toMatchObject({ method: "POST", path: "/auth/login", body: { identifier: "meena.singh", password: "Sch00l@Teach1" } });
    await waitFor(() => expect(router.state.location.pathname).toBe("/dashboard"));
  });

  it("still signs in with an email", async () => {
    const { calls, user } = openPage();
    await user.type(await screen.findByLabelText("Email or username"), "Admin@School.example");
    await user.type(screen.getByLabelText("Password"), "Sch00l@Admin");
    await user.click(screen.getByRole("button", { name: "Login" }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(writes(calls)[0].body).toMatchObject({ identifier: "admin@school.example" });
  });

  it("shows what is typed in small letters (an email or a username is never kept in capitals)", async () => {
    const { user } = openPage();
    const box = await screen.findByLabelText("Email or username");
    await user.type(box, "Admin@School.example");
    expect(box).toHaveValue("admin@school.example");
  });

  it("says what is wrong with the box before anything is sent", async () => {
    const { calls, user } = openPage();
    await user.type(await screen.findByLabelText("Email or username"), "two words");
    await user.type(screen.getByLabelText("Password"), "x");
    await user.click(screen.getByRole("button", { name: "Login" }));
    expect(await screen.findByText("Enter a valid email address or username.")).toBeInTheDocument();
    expect(writes(calls)).toHaveLength(0);
  });

  it("shows the server's words when the sign-in is refused", async () => {
    const { user } = openPage({
      "POST /auth/login": () => new Response(JSON.stringify({ success: false, message: "Invalid email/username or password" }), { status: 401, headers: { "Content-Type": "application/json" } }),
    });
    await user.type(await screen.findByLabelText("Email or username"), "meena.singh");
    await user.type(screen.getByLabelText("Password"), "Wrong@1234");
    await user.click(screen.getByRole("button", { name: "Login" }));
    expect(await screen.findByText("Invalid email/username or password")).toBeInTheDocument();
  });
});
