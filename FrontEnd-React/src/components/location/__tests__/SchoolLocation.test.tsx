import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import type { LocationValues } from "../../../types/location";
import { SchoolLocation } from "../SchoolLocation";
import type { PickerProps } from "../../../types/location";

// Google itself is never loaded: a stand-in map that picks a place from its "search".
const config = vi.hoisted(() => ({ GOOGLE_MAPS_KEY: "", GOOGLE_MAP_ID: "DEMO_MAP_ID" }));
vi.mock("../../transport/mapConfig", () => config);
vi.mock("../GooglePlacePicker", () => ({
  GooglePlacePicker: ({ onChosen, locateButton }: PickerProps) => (
    <div>
      {locateButton}
      <button
        type="button"
        onClick={() =>
          onChosen({ lat: 23.23321, lng: 77.4343 }, [
            { types: ["locality"], text: "Bhopal" },
            { types: ["postal_code"], text: "462016" },
          ])
        }
      >
        Pick a place
      </button>
    </div>
  ),
}));

const EMPTY: LocationValues = { addressLine1: "", addressLine2: "", city: "", district: "", division: "", state: "", pincode: "", latitude: "", longitude: "" };

/** The component as a form uses it: its patches are kept, and shown back to it. */
function show(onPatch = vi.fn()) {
  function Form() {
    const [values, setValues] = useState(EMPTY);
    return (
      <SchoolLocation
        id="location"
        values={values}
        onPatch={(patch) => {
          onPatch(patch);
          setValues({ ...values, ...patch });
        }}
      >
        <p>City: {values.city}</p>
      </SchoolLocation>
    );
  }
  render(<Form />);
  return onPatch;
}

/** A device whose location answers as `answer` says. */
function device(answer: (ok: PositionCallback, fail: PositionErrorCallback) => void) {
  const watchPosition = vi.fn((ok: PositionCallback, fail: PositionErrorCallback) => {
    answer(ok, fail);
    return 1;
  });
  const clearWatch = vi.fn();
  Object.defineProperty(navigator, "geolocation", { configurable: true, value: { watchPosition, clearWatch } });
  return { watchPosition, clearWatch };
}
const at = (latitude: number, longitude: number, accuracy: number) => ({ coords: { latitude, longitude, accuracy } }) as GeolocationPosition;

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  config.GOOGLE_MAPS_KEY = "";
});

describe("the school's location", () => {
  it("saves the exact spot of the device, without a Google key too", () => {
    const { watchPosition, clearWatch } = device((ok) => ok(at(23.2332109, 77.4343001, 8)));
    const onPatch = show();
    expect(screen.getByText(/The map is not set up yet/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Use my location" }));

    expect(onPatch).toHaveBeenCalledWith({ latitude: "23.2332109", longitude: "77.4343001" });
    expect(watchPosition.mock.calls[0]).toHaveLength(3);
    expect(clearWatch).toHaveBeenCalledWith(1);
    expect(screen.getByText(/within about 8 m/)).toBeTruthy();
  });

  it("waits for a better answer, takes the most accurate one, and warns when it is still rough", () => {
    vi.useFakeTimers();
    device((ok) => {
      ok(at(10, 70, 900));
      ok(at(11, 71, 400));
      ok(at(12, 72, 700));
    });
    const onPatch = show();
    fireEvent.click(screen.getByRole("button", { name: "Use my location" }));
    expect(onPatch).not.toHaveBeenCalled();

    act(() => vi.advanceTimersByTime(8000));

    expect(onPatch).toHaveBeenCalledWith({ latitude: "11.0000000", longitude: "71.0000000" });
    expect(screen.getByText(/only accurate to about 400 m/)).toBeTruthy();
  });

  it("says what to do when location is blocked", () => {
    device((_ok, fail) => fail({ code: 1, PERMISSION_DENIED: 1 } as GeolocationPositionError));
    const onPatch = show();
    fireEvent.click(screen.getByRole("button", { name: "Use my location" }));
    expect(screen.getByRole("alert").textContent).toMatch(/Location is blocked/);
    expect(onPatch).not.toHaveBeenCalled();
  });

  it("fills the pin and the address together from a searched place, and can take the pin away", async () => {
    config.GOOGLE_MAPS_KEY = "test-key";
    const onPatch = show();

    fireEvent.click(await screen.findByRole("button", { name: "Pick a place" }));

    expect(onPatch).toHaveBeenCalledTimes(1);
    expect(onPatch).toHaveBeenCalledWith({ city: "Bhopal", pincode: "462016", latitude: "23.2332100", longitude: "77.4343000" });
    expect(screen.getByText("City: Bhopal")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Check in Google Maps" }).getAttribute("href")).toContain("23.23321,77.4343");

    fireEvent.click(screen.getByRole("button", { name: "Remove pin" }));
    expect(screen.queryByRole("link", { name: "Check in Google Maps" })).toBeNull();
  });
});
