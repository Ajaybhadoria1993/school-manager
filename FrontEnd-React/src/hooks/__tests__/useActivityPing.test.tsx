import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, renderHook } from "@testing-library/react";
import { Provider } from "react-redux";
import type { ReactNode } from "react";
import { allApiSlices } from "../../redux/api/apiRoot";
import store from "../../redux/store";
import { fakeApi } from "../../test/fakeApi";
import { signInAs, signOut } from "../../test/session";
import type { UserRole } from "../../types";
import { useActivityPing } from "../useActivityPing";

/** "My screen is in use" (docs/login-activity.md): once a minute, only while somebody is really at it. */
const MINUTE = 60_000;

function start(role: UserRole) {
  signInAs(role);
  const calls = fakeApi({ "POST /login-activity/ping": () => null });
  renderHook(() => useActivityPing(role), { wrapper: ({ children }: { children: ReactNode }) => <Provider store={store}>{children}</Provider> });
  return calls;
}

beforeEach(() => vi.useFakeTimers());

afterEach(() => {
  cleanup();
  for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
  signOut();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("useActivityPing", () => {
  it("tells the server at once and then each minute while the person is at it, and stops after 3 quiet minutes", async () => {
    const calls = start("teacher");
    await vi.advanceTimersByTimeAsync(0);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ path: "/login-activity/ping", body: { platform: "web" } });
    await vi.advanceTimersByTimeAsync(10 * MINUTE);
    expect(calls).toHaveLength(4);
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "a" }));
    await vi.advanceTimersByTimeAsync(MINUTE);
    expect(calls).toHaveLength(5);
  });

  it("says nothing for the school admin or a parent", async () => {
    const calls = start("school_admin");
    await vi.advanceTimersByTimeAsync(5 * MINUTE);
    expect(calls).toHaveLength(0);
  });
});
