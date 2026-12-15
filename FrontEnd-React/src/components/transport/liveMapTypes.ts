import type { LiveVehicle } from "../../types";
import type { Stamped } from "../../utils/tracking";

/** A vehicle that has reported, with the moment this page learned of its position. */
export interface MapVehicle {
  item: LiveVehicle;
  stamped: Stamped;
}

/** What every map (Google, or the Leaflet fallback) is given; the two are interchangeable. */
export interface LiveMapProps {
  vehicles: MapVehicle[];
  liveWithinSeconds: number;
  /** Re-read by the page every few seconds so ages and the live/offline colour keep up. */
  now: number;
  selectedId: string | null;
  onSelect: (id: string) => void;
  fitSignal: number;
  /** Keep the first vehicle in view as it moves (a parent following their child's bus). */
  follow?: boolean;
}
