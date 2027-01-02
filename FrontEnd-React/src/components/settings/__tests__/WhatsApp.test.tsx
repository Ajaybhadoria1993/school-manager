import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import store from "../../../redux/store";
import { whatsappApi } from "../../../redux/api/whatsappApi";
import { fakeApi } from "../../../test/fakeApi";
import { ToastProvider } from "../../ui/toast-context";
import { WhatsAppPermissionCard } from "../../review/WhatsAppPermissionCard";
import { WhatsAppSettingCard } from "../WhatsAppSettingCard";

afterEach(() => {
  cleanup();
  store.dispatch(whatsappApi.util.resetApiState());
  vi.unstubAllGlobals();
});

const staffReport = { mobile: null, time: "11:00" };

const open = (ui: React.ReactNode) => {
  render(
    <Provider store={store}>
      <ToastProvider>{ui}</ToastProvider>
    </Provider>
  );
  return userEvent.setup();
};

describe("the school's WhatsApp switch", () => {
  it("is not there until the super admin gives the school the feature", async () => {
    const calls = fakeApi({ "GET /whatsapp": () => ({ allowed: false, enabled: true, staffReport }) });
    open(<WhatsAppSettingCard />);
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(screen.queryByRole("switch")).not.toBeInTheDocument();
  });

  it("is on once given, and the school can turn it off", async () => {
    let enabled = true;
    const calls = fakeApi({
      "GET /whatsapp": () => ({ allowed: true, enabled, staffReport }),
      "PUT /whatsapp": (body) => {
        enabled = (body as { enabled: boolean }).enabled;
        return { allowed: true, enabled };
      },
    });
    const user = open(<WhatsAppSettingCard />);
    const toggle = await screen.findByRole("switch");
    expect(toggle).toHaveAttribute("aria-checked", "true");
    await user.click(toggle);
    await waitFor(() => expect(screen.getByRole("switch")).toHaveAttribute("aria-checked", "false"));
    expect(calls.find((c) => c.method === "PUT")?.body).toEqual({ enabled: false });
  });
});

describe("the staff attendance report", () => {
  it("takes the school's number and time, and refuses a number that is not one", async () => {
    let report: { mobile: string | null; time: string } = staffReport;
    const calls = fakeApi({
      "GET /whatsapp": () => ({ allowed: true, enabled: true, staffReport: report }),
      "PUT /whatsapp/staff-report": (body) => {
        report = body as typeof report;
        return { allowed: true, enabled: true, staffReport: report };
      },
    });
    const user = open(<WhatsAppSettingCard />);
    const number = await screen.findByPlaceholderText("10-digit mobile number");
    const save = screen.getByRole("button", { name: "Save report" });
    await user.type(number, "12345");
    await user.click(save);
    expect(await screen.findByRole("alert")).toHaveTextContent("Enter a 10-digit mobile number");
    expect(calls.filter((c) => c.method === "PUT")).toHaveLength(0);

    await user.clear(number);
    await user.type(number, "9812345678");
    await user.click(save);
    await waitFor(() => expect(calls.find((c) => c.method === "PUT")?.body).toEqual({ mobile: "9812345678", time: "11:00" }));
  });
});

describe("the super admin's permission", () => {
  it("sends the school's permission", async () => {
    const calls = fakeApi({ "PUT /tenants/s1/whatsapp": () => ({ allowed: true, enabled: true }) });
    const user = open(<WhatsAppPermissionCard schoolId="s1" access={{ allowed: false, enabled: true }} />);
    await user.click(screen.getByRole("switch"));
    expect(calls).toHaveLength(0);
    await user.click(await screen.findByRole("button", { name: "Yes, turn on" }));
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0].body).toEqual({ allowed: true });
  });
});
