import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { avatarKind } from "../avatarKind";
import { GenderAvatar } from "../GenderAvatar";

describe("the picture shown for a student with no photo", () => {
  it("is a boy for Male, a girl for Female, and a plain person for Other or when the gender is not known", () => {
    expect(avatarKind("Male")).toBe("boy");
    expect(avatarKind("Female")).toBe("girl");
    expect(avatarKind("Other")).toBe("neutral");
    expect(avatarKind(null)).toBe("neutral");
    expect(avatarKind(undefined)).toBe("neutral");
  });

  it("draws the avatar of that kind", () => {
    const { container, rerender } = render(<GenderAvatar gender="Male" />);
    expect(container.querySelector("svg")).toHaveAttribute("data-avatar", "boy");
    rerender(<GenderAvatar gender="Female" />);
    expect(container.querySelector("svg")).toHaveAttribute("data-avatar", "girl");
    rerender(<GenderAvatar gender={null} />);
    expect(container.querySelector("svg")).toHaveAttribute("data-avatar", "neutral");
  });
});
