import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { ToastProvider } from "../../ui/toast-context";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import { fakeApi } from "../../../test/fakeApi";
import { signInAs, signOut } from "../../../test/session";
import { SchoolFeaturesCard } from "../SchoolFeaturesCard";

afterEach(() => {
  cleanup();
  signOut();
  allApiSlices.forEach((api) => store.dispatch(api.util.resetApiState()));
  vi.unstubAllGlobals();
});

const FEATURES = [
  { key: "fees", group: "Money", label: "Fees", hint: "Fees." },
  { key: "chat", group: "Money", label: "Chat", hint: "Chat." },
];

it("does not lose the first switch when a second is flipped before the list is read again", async () => {
  signInAs("super_admin");
  let saved: string[] = [];
  let reads = 0;
  let answer = () => {};
  const calls = fakeApi({
    // The read after a save is slow.
    "GET /tenants/s1/features": async () => {
      const now = saved;
      if (++reads > 1) await new Promise<void>((resolve) => (answer = resolve));
      return { features: FEATURES, disabled: now };
    },
    "PUT /tenants/s1/features": (body) => {
      saved = (body as { disabled: string[] }).disabled;
      return { features: FEATURES, disabled: saved };
    },
  });
  render(
    <Provider store={store}>
      <ToastProvider>
        <SchoolFeaturesCard schoolId="s1" />
      </ToastProvider>
    </Provider>
  );
  const user = userEvent.setup();
  await user.click(await screen.findByRole("switch", { name: "Fees" }));
  await user.click(await screen.findByRole("button", { name: /^Yes/ }));
  await waitFor(() => expect(reads).toBe(2));
  // The save is in, the list not yet: the switch still shows off and takes no click.
  expect(screen.getByRole("switch", { name: "Fees" })).toHaveAttribute("aria-checked", "false");
  await user.click(screen.getByRole("switch", { name: "Chat" }));
  expect(calls.filter((c) => c.method === "PUT")).toHaveLength(1);

  answer();
  await waitFor(() => expect(screen.getByRole("switch", { name: "Chat" })).not.toHaveAttribute("aria-busy"));
  await user.click(screen.getByRole("switch", { name: "Chat" }));
  await user.click(await screen.findByRole("button", { name: /^Yes/ }));
  await waitFor(() => expect(saved).toEqual(["fees", "chat"]));
  answer();
});
