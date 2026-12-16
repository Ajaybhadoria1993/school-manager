import { fireEvent, render, screen } from "@testing-library/react";
import { Link, MemoryRouter } from "react-router";
import { UpgradeHint } from "../UpgradeHint";
import { describe, expect, it } from "vitest";
import { FeatureGate } from "../FeatureGate";
import { FeaturesOffContext, featuresOffFor, isPathOff } from "../featureFlags";
import type { AuthUser, TenantState } from "../../types";

const tenant = { disabledFeatures: ["fees", "chat"] } as TenantState;
const as = (role: AuthUser["role"]) => ({ role }) as AuthUser;

describe("feature switches", () => {
  it("apply to the school's people, not to parents or the platform team", () => {
    expect(featuresOffFor(as("school_admin"), tenant)).toEqual(["fees", "chat"]);
    expect(featuresOffFor(as("parent"), tenant)).toEqual([]);
    expect(featuresOffFor(as("super_admin"), tenant)).toEqual([]);
  });

  it("close a feature's pages and those under them only", () => {
    expect(isPathOff("/fees/students/1", ["fees"])).toBe(true);
    expect(isPathOff("/fees", ["fees"])).toBe(true);
    expect(isPathOff("/feesx", ["fees"])).toBe(false);
    expect(isPathOff("/students", ["fees"])).toBe(false);
  });

  it("say Upgrade your plan under the mouse, and keep a switched off link from going anywhere", () => {
    render(
      <MemoryRouter>
        <FeaturesOffContext.Provider value={["fees"]}>
          <a href="/fees/students">
            <span>Student fees</span>
          </a>
          <a href="/students">Students</a>
          <UpgradeHint />
        </FeaturesOffContext.Provider>
      </MemoryRouter>
    );
    expect(screen.queryByTestId("upgrade-hint")).toBeNull();
    fireEvent.mouseOver(screen.getByText("Student fees"));
    expect(screen.getByTestId("upgrade-hint")).toHaveTextContent("Upgrade your plan");
    expect(screen.getByTestId("upgrade-hint")).toHaveAttribute("aria-hidden", "false");
    fireEvent.mouseOver(screen.getByText("Students"));
    expect(screen.getByTestId("upgrade-hint")).toHaveAttribute("aria-hidden", "true");
    expect(fireEvent.click(screen.getByText("Student fees"))).toBe(false);
  });

  it("show the cover again on the same row after the page changes under the mouse", () => {
    render(
      <MemoryRouter>
        <FeaturesOffContext.Provider value={["fees"]}>
          <a href="/fees">Fees</a>
          <Link to="/students">Go elsewhere</Link>
          <UpgradeHint />
        </FeaturesOffContext.Provider>
      </MemoryRouter>
    );
    fireEvent.mouseOver(screen.getByText("Fees"));
    // By the keyboard or the Back button: the mouse does not move.
    fireEvent.click(screen.getByText("Go elsewhere"));
    expect(screen.getByTestId("upgrade-hint")).toHaveAttribute("aria-hidden", "true");
    fireEvent.mouseOver(screen.getByText("Fees"));
    expect(screen.getByTestId("upgrade-hint")).toHaveAttribute("aria-hidden", "false");
  });

  it("leave a control grey and dead while off, and as it is while on", () => {
    const draw = (off: string[]) =>
      render(
        <FeaturesOffContext.Provider value={off}>
          <FeatureGate feature="photoUpload">
            <button>Add photo</button>
          </FeatureGate>
        </FeaturesOffContext.Provider>
      );
    const off = draw(["photoUpload"]);
    expect(screen.getByText("Add photo").closest("[inert]")).not.toBeNull();
    off.unmount();
    draw([]);
    expect(screen.getByText("Add photo").closest("[inert]")).toBeNull();
  });
});
