import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { RouterProvider, createMemoryRouter } from "react-router";
import { authApi } from "../../../redux/api/authApi";
import store from "../../../redux/store";
import { authChecked, signedOut } from "../../../redux/slices/authSlice";
import { fakeApi, type Handler } from "../../../test/fakeApi";
import LoginPage from "../Login";
import SignupPage from "../Signup";

// jsdom loads no outside scripts: Google's and Cloudflare's are stood in for below.
vi.mock("../../../utils/loadScript", () => ({ loadScript: () => Promise.resolve() }));

const SESSION = () => ({
  user: { id: "u1", name: "Meena Rao", email: "meena@gmail.com", username: null, role: "school_admin", tenantId: "t1", emailVerifiedAt: null },
  tenant: { id: "t1", name: "Sunrise Public School", approvalStatus: "approved", isActive: true },
  accessToken: "access",
  refreshToken: "refresh",
  token: "access",
});

let pressGoogle: (credential: string) => void;
let answerCaptcha: (token: string) => void;

beforeEach(() => {
  vi.stubEnv("VITE_GOOGLE_CLIENT_ID", "test-client");
  vi.stubEnv("VITE_TURNSTILE_SITE_KEY", "test-site");
  // Only the sign-in part of `google` is faked (the Maps types make the full `google` object required).
  window.google = {
    accounts: {
      id: {
        initialize: ({ callback }: { callback: (response: { credential: string }) => void }) => {
          pressGoogle = (credential) => callback({ credential });
        },
        renderButton: () => {},
      },
    },
  } as unknown as typeof window.google;
  window.turnstile = {
    render: (_box, options) => {
      answerCaptcha = options.callback;
      return "widget";
    },
    remove: () => {},
  };
  store.dispatch(signedOut());
  store.dispatch(authChecked());
});

afterEach(() => {
  cleanup();
  store.dispatch(authApi.util.resetApiState());
  store.dispatch(signedOut());
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  delete (window as { google?: unknown }).google;
  delete window.turnstile;
});

function open(page: "login" | "signup", handlers: Record<string, Handler>) {
  const calls = fakeApi(handlers);
  // The captcha travels in a header, which fakeApi does not keep.
  const captchaSent: (string | null)[] = [];
  const answer = globalThis.fetch;
  vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) => {
    captchaSent.push((input instanceof Request ? input.headers : new Headers(init?.headers)).get("x-captcha-token"));
    return answer(input, init);
  });
  const router = createMemoryRouter(
    [
      { path: "/login", element: <LoginPage /> },
      { path: "/signup", element: <SignupPage /> },
      { path: "*", element: <p>Signed in</p> },
    ],
    { initialEntries: [`/${page}`] }
  );
  render(
    <Provider store={store}>
      <RouterProvider router={router} />
    </Provider>
  );
  return { calls, captchaSent, router, user: userEvent.setup() };
}

describe("Sign in with Google and the captcha", () => {
  it("sends Google's credential and leaves the sign-in page", async () => {
    const { calls, router } = open("login", { "POST /auth/google": () => SESSION() });
    await waitFor(() => expect(pressGoogle).toBeDefined());
    await act(async () => pressGoogle("google-id-token"));
    await waitFor(() => expect(router.state.location.pathname).not.toBe("/login"));
    expect(calls[0]).toMatchObject({ path: "/auth/google", body: { credential: "google-id-token" } });
  });

  it("keeps Login shut until the captcha is answered, then sends the answer beside the form", async () => {
    const { calls, captchaSent, user } = open("login", { "POST /auth/login": () => SESSION() });
    await user.type(await screen.findByLabelText("Email or username"), "meena@gmail.com");
    await user.type(screen.getByLabelText("Password"), "Passw0rd@1");
    const button = screen.getByRole("button", { name: /^Login/ });
    expect(button).toBeDisabled();

    act(() => answerCaptcha("human"));
    await user.click(button);
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(captchaSent[0]).toBe("human");
    expect(calls[0].body).toEqual({ identifier: "meena@gmail.com", password: "Passw0rd@1" });
  });

  it("asks for the school's name before registering it with Google", async () => {
    const { calls, user } = open("signup", { "POST /auth/google/signup": () => SESSION() });
    const name = await screen.findByLabelText(/School name/);
    await act(async () => pressGoogle("google-id-token"));
    expect(screen.getByText("Enter your school's name, then continue with Google.")).toBeInTheDocument();
    expect(calls).toHaveLength(0);

    await user.type(name, "Sunrise Public School");
    await act(async () => pressGoogle("google-id-token"));
    await waitFor(() => expect(calls[0]).toMatchObject({ path: "/auth/google/signup", body: { schoolName: "Sunrise Public School" } }));
  });
});
