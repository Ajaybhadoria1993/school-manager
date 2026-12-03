import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import store from "../../../redux/store";
import { EventDialog } from "../EventDialog";

/** The name of a holiday or an event is words, not markup: the same rule as the server's (a student's or a teacher's name says it too). */

afterEach(cleanup);

describe("the name of a holiday or an event", () => {
  it("says it cannot contain < or >, and does not send it", async () => {
    const user = userEvent.setup();
    const onDone = vi.fn();
    render(
      <Provider store={store}>
        <EventDialog event={null} initialDay="2026-12-15" onClose={() => {}} onDone={onDone} />
      </Provider>
    );
    await user.type(screen.getByPlaceholderText("Diwali, Annual function..."), "<b>Party</b>");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("The name cannot contain < or >")).toBeTruthy();
    expect(onDone).not.toHaveBeenCalled();
  });
});
