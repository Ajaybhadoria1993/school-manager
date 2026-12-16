import type { ReactNode } from "react";

export interface GeoPoint {
  lat: number;
  lng: number;
}

/** The address boxes a place picked on the map can fill. */
export type AddressValues = Record<"addressLine1" | "addressLine2" | "city" | "district" | "division" | "state" | "pincode", string>;

/** The address boxes with the map pin, as a form holds them (the pin as text, "" when there is none). */
export type LocationValues = AddressValues & { latitude?: string; longitude?: string };

/** One part of an address as Google names it ("postal_code", "locality"), whichever Google service it came from. */
export interface GooglePart {
  types: string[];
  text: string;
}

/** Where a phone or computer says it is, and how many metres it may be out. Sent when marking attendance. */
export interface DeviceSpot {
  latitude: number;
  longitude: number;
  accuracy: number;
}

export interface PickerProps {
  id: string;
  point: GeoPoint | null;
  /** The latest answer of "Use my location"; `n` changes with every answer. */
  gps: { point: GeoPoint; n: number } | null;
  /** A pin put or dragged by hand. */
  onPoint: (point: GeoPoint) => void;
  /** A place picked from the search: its pin and its address, together. */
  onChosen: (point: GeoPoint, parts: GooglePart[]) => void;
  /** The address at the pin, answered later; `replace` for "Use my location", false for a moved pin. */
  onFound: (parts: GooglePart[], replace: boolean) => void;
  onFail: () => void;
  /** The "Use my location" button, placed beside the search box. */
  locateButton: ReactNode;
}

/** One line of the place search's list. */
export interface PlaceSuggestion {
  id: string;
  name: string;
  address: string;
  prediction: google.maps.places.PlacePrediction;
}
