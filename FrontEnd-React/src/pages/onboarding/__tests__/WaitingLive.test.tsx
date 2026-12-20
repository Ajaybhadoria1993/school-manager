import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { Provider } from "react-redux";
import { RouterProvider, createMemoryRouter } from "react-router";
import { ToastProvider } from "../../../components/ui/toast-context";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import { sessionStarted, signedOut } from "../../../redux/slices/authSlice";
import { fakeApi } from "../../../test/fakeApi";
import { setTokens, clearTokens } from "../../../utils/auth";
import type { OnboardingState } from "../../../types";
import Onboarding from "../Onboarding";

/** Waiting for approval: the platform team's answer moves the screen at once, on the live line, not at the next look (2026-12-20). */

const handlers = vi.hoisted(() => new Map<string, (...args: unknown[]) => void>());
vi.mock("socket.io-client", () => ({
  io: () => {
    const socket = { id: "s1", on: (event: string, fn: (...args: unknown[]) => void) => (handlers.set(event, fn), socket), connect: () => socket, disconnect: () => socket, removeAllListeners: () => socket };
    return socket;
  },
}));

const WAITING = {
  approvalStatus: "pending",
  onboarding: { status: "COMPLETED", currentStep: 4, completedSteps: [1, 2, 3, 4], submittedAt: "2026-12-20T05:00:00.000Z", resubmittedCount: 0 },
  rejectionReason: null,
  steps: {
    1: { schoolName: "Sunrise Public School", schoolType: "Private", boards: [], lowestClass: null, highestClass: null },
    2: { city: "Bhopal", state: "Madhya Pradesh", schoolPhone: "9812345678" },
    3: { adminName: "Asha Verma", designation: "Principal", designationOther: "", mobile: "9876543210" },
    4: { confirmed: true },
  },
} as unknown as OnboardingState;

const who = (approvalStatus: string) => ({
  user: { id: "u1", name: "Asha Verma", email: "asha@school.example", username: null, role: "school_admin" as const, tenantId: "t1", emailVerifiedAt: null },
  tenant: { id: "t1", name: "Sunrise Public School", approvalStatus, isActive: true },
});

afterEach(() => {
  cleanup();
  clearTokens();
  handlers.clear();
  for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
  store.dispatch(signedOut());
  vi.unstubAllGlobals();
});

describe("the waiting screen", () => {
  it("goes to the dashboard as soon as the school is approved", async () => {
    setTokens("token-1", "refresh-1");
    store.dispatch(sessionStarted(who("pending") as never));
    fakeApi({ "GET /onboarding": () => WAITING, "GET /auth/me": () => who("approved") });
    const router = createMemoryRouter(
      [
        { path: "/onboarding", element: <Onboarding /> },
        { path: "/dashboard", element: <p>Dashboard page</p> },
      ],
      { initialEntries: ["/onboarding"] }
    );
    render(
      <Provider store={store}>
        <ToastProvider>
          <RouterProvider router={router} />
        </ToastProvider>
      </Provider>
    );
    expect(await screen.findByText("Sunrise Public School", {}, { timeout: 5000 })).toBeInTheDocument();
    await act(async () => handlers.get("data:changed")?.({ areas: ["tenants"], by: null }));
    await waitFor(() => expect(screen.getByText("Dashboard page")).toBeInTheDocument());
  });
});
