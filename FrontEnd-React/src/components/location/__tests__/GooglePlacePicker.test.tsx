import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { GooglePlacePicker } from "../GooglePlacePicker";

/** A stand-in for Google: one suggestion, and one address for every spot. */
const google_ = vi.hoisted(() => {
  const parts = [{ types: ["locality"], longText: "Bhopal" }];
  const prediction = {
    placeId: "p1",
    mainText: { text: "Sunrise School" },
    secondaryText: { text: "Arera Colony, Bhopal" },
    text: { text: "Sunrise School, Arera Colony, Bhopal" },
    toPlace: () => ({ fetchFields: async () => undefined, location: { lat: () => 23.2, lng: () => 77.4 }, addressComponents: parts }),
  };
  return {
    libraries: {
      places: {
        AutocompleteSessionToken: class {},
        AutocompleteSuggestion: { fetchAutocompleteSuggestions: vi.fn(async () => ({ suggestions: [{ placePrediction: prediction }] })) },
      },
      geocoding: {
        Geocoder: class {
          geocode = async () => ({
            results: [
              { types: ["plus_code"], address_components: [{ types: ["locality"], long_name: "7JCJ+2X" }] },
              { types: ["route"], address_components: [{ types: ["locality"], long_name: "Bhopal" }] },
            ],
          });
        },
      },
    } as Record<string, unknown>,
    map: { panTo: vi.fn(), setZoom: vi.fn() },
  };
});

vi.mock("@vis.gl/react-google-maps", () => ({
  APIProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
  Map: ({ children, onClick }: { children: ReactNode; onClick: (e: unknown) => void }) => (
    <div>
      <button type="button" onClick={() => onClick({ detail: { latLng: { lat: 23.5, lng: 77.5 } } })}>
        Tap the map
      </button>
      {children}
    </div>
  ),
  RenderingType: { RASTER: "RASTER" },
  AdvancedMarker: ({ title }: { title: string }) => <div title={title} />,
  useMap: () => google_.map,
  useMapsLibrary: (name: string) => google_.libraries[name],
}));

function show() {
  const props = { onPoint: vi.fn(), onChosen: vi.fn(), onFound: vi.fn(), onFail: vi.fn() };
  const onSubmit = vi.fn((e: React.FormEvent) => e.preventDefault());
  render(
    <form onSubmit={onSubmit}>
      <GooglePlacePicker id="location" point={null} gps={null} {...props} locateButton={null} />
    </form>
  );
  return { ...props, onSubmit, box: screen.getByRole("combobox", { name: /Search for your school/ }) };
}

afterEach(cleanup);

describe("the map's search box", () => {
  it("suggests places with their address, and Enter picks one without sending the form", async () => {
    const { box, onChosen, onSubmit } = show();
    fireEvent.change(box, { target: { value: "sunr" } });

    const option = await screen.findByRole("option", { name: /Sunrise School/ });
    expect(option.textContent).toContain("Arera Colony, Bhopal");
    expect(fireEvent.keyDown(box, { key: "Enter" })).toBe(false);

    await waitFor(() => expect(onChosen).toHaveBeenCalledWith({ lat: 23.2, lng: 77.4 }, [{ types: ["locality"], text: "Bhopal" }]));
    expect((box as HTMLInputElement).value).toBe("Sunrise School, Arera Colony, Bhopal");
    expect(google_.map.panTo).toHaveBeenCalledWith({ lat: 23.2, lng: 77.4 });
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("a tap on the map sets the pin, then reads the address there without the plus code", async () => {
    const { onPoint, onFound } = show();
    fireEvent.click(screen.getByRole("button", { name: "Tap the map" }));
    expect(onPoint).toHaveBeenCalledWith({ lat: 23.5, lng: 77.5 });
    await waitFor(() => expect(onFound).toHaveBeenCalledWith([{ types: ["locality"], text: "Bhopal" }], false));
  });
});
