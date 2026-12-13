import { render, screen } from "@testing-library/react";
import { Clock3 } from "lucide-react";
import { describe, expect, it } from "vitest";
import { FigureTile } from "../TimingParts";

/** 2026-12-13: the School time card of Class timetables showed "8:15 AM – 12:10 …": a long time was cut. */
describe("FigureTile: a long figure is shown whole", () => {
  it("never cuts the figure, and keeps AM/PM with its time when the line wraps", () => {
    render(<FigureTile label="School time" value="8:15 AM – 12:10 PM" icon={Clock3} />);

    const figure = screen.getByText(/8:15/);
    expect(figure).not.toHaveClass("truncate");
    expect(figure.textContent).toBe("8:15 AM – 12:10 PM");
  });
});
