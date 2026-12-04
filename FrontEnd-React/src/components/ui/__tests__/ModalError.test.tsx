import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { ModalError } from "../AppModal";

/**
 * 2026-12-04: a long dialog said the server's refusal under its last box, out of sight, so Save looked as if it had done nothing. The note
 * brings itself into view.
 */
afterEach(() => {
  cleanup();
  delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
});

describe("the server's refusal in a dialog", () => {
  it("is scrolled into view when it appears, and again when it says something else", () => {
    const scrolled = vi.fn();
    Element.prototype.scrollIntoView = scrolled;
    const { rerender } = render(<ModalError message={null} />);
    expect(scrolled).not.toHaveBeenCalled();
    rerender(<ModalError message="These days are taken" />);
    expect(screen.getByText("These days are taken")).toBeInTheDocument();
    expect(scrolled).toHaveBeenCalledTimes(1);
    expect(scrolled).toHaveBeenCalledWith({ block: "nearest" });
    rerender(<ModalError message="These days are taken" />);
    expect(scrolled).toHaveBeenCalledTimes(1);
    rerender(<ModalError message="The name is taken" />);
    expect(scrolled).toHaveBeenCalledTimes(2);
  });
});
