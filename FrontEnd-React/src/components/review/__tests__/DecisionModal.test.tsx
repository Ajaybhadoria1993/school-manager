import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import { fakeApi } from "../../../test/fakeApi";
import { signInAs, signOut } from "../../../test/session";
import { DecisionModal, type DecisionKind } from "../DecisionModal";

/** Approving a school, the super admin says how many months it is free (2026-12-05). */

function open(kind: DecisionKind) {
  signInAs("super_admin");
  const calls = fakeApi({ "GET /plans": () => ({ slabs: [], yearlyDiscountPercent: 0, freeMonths: 3 }) });
  const onConfirm = vi.fn();
  render(
    <Provider store={store}>
      <DecisionModal kind={kind} open schoolName="Sunrise" working={false} error={null} onClose={() => {}} onConfirm={onConfirm} />
    </Provider>
  );
  return { calls, onConfirm, user: userEvent.setup() };
}

afterEach(() => {
  cleanup();
  act(() => void signOut());
  for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
  vi.unstubAllGlobals();
});

const box = () => screen.getByLabelText(/^Free months/);

describe("approving a school", () => {
  it("starts with the usual free months and sends them", async () => {
    const { onConfirm, user } = open("approve");
    await waitFor(() => expect(box()).toHaveValue("3"));
    await user.click(screen.getByRole("button", { name: "Approve" }));
    expect(onConfirm).toHaveBeenCalledWith("", 3);
  });

  it("sends the number chosen for this school, none included", async () => {
    const { onConfirm, user } = open("approve");
    await waitFor(() => expect(box()).toHaveValue("3"));
    await user.clear(box());
    await user.type(box(), "0");
    await user.click(screen.getByRole("button", { name: "Approve" }));
    expect(onConfirm).toHaveBeenCalledWith("", 0);
  });

  it("does not approve with more than 24 months", async () => {
    const { onConfirm, user } = open("approve");
    await waitFor(() => expect(box()).toHaveValue("3"));
    await user.clear(box());
    await user.type(box(), "30");
    await user.click(screen.getByRole("button", { name: "Approve" }));
    expect(screen.getByText("Up to 24 months")).toBeInTheDocument();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("asks nothing of the kind when a school is sent back", () => {
    const { calls } = open("reject");
    expect(screen.queryByLabelText(/^Free months/)).not.toBeInTheDocument();
    expect(calls).toHaveLength(0);
  });
});
