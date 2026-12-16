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
