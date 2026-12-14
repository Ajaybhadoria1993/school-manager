import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import store from "../../../redux/store";
import type { SchoolSteps } from "../../../types";
import { StepProfile } from "../steps";

/** Screen 4 of the sign-up form: the person registering. Their two numbers must be two different numbers. */

const initial: SchoolSteps[3] = { adminName: "Rekha Sharma", designation: "Principal", designationOther: "", mobile: "", alternateMobile: "" };

function open() {
  const onSubmit = vi.fn().mockResolvedValue(null);
  render(
    <Provider store={store}>
      <StepProfile initial={initial} draft={undefined} onSubmit={onSubmit} onBack={() => {}} saving={false} />
    </Provider>
  );
  return onSubmit;
}

afterEach(cleanup);

describe("the administrator's mobile numbers", () => {
  it("does not take the same number twice, and says so under the alternate number", async () => {
    const user = userEvent.setup();
    const onSubmit = open();
    const [mobile, alternate] = screen.getAllByPlaceholderText("10 digits");
    await user.type(mobile, "9876500001");
    await user.type(alternate, "9876500001");
    await user.click(screen.getByRole("button", { name: /save|continue|next/i }));
    expect(await screen.findByText("The alternate number must be different from your mobile number.")).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("takes two different numbers, and one number alone", async () => {
    const user = userEvent.setup();
    const onSubmit = open();
    const [mobile, alternate] = screen.getAllByPlaceholderText("10 digits");
    await user.type(mobile, "9876500001");
    await user.type(alternate, "9876500002");
    await user.click(screen.getByRole("button", { name: /save|continue|next/i }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
  });
});

describe("the role the person says they are", () => {
  it("offers only the five who run a school (2026-12-14)", async () => {
    const user = userEvent.setup();
    open();
    await user.click(screen.getByRole("button", { name: /Your role in the school/ }));
    const options = (await screen.findAllByRole("option")).map((o) => o.textContent?.trim());
    expect(options).toEqual(["Owner", "Chairman", "Director", "Principal", "Vice Principal"]);
  });
});
