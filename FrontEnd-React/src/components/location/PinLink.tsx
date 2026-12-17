import { mapsLink, readPoint } from "../../utils/placeAddress";

/** The school's map pin as a link to the spot in Google Maps; nothing when no pin was set. */
export function PinLink({ latitude, longitude }: { latitude?: string; longitude?: string }) {
  const point = readPoint(latitude, longitude);
  if (!point) return null;
  return (
    <a href={mapsLink(point)} target="_blank" rel="noreferrer" className="text-sm font-semibold text-primary underline [overflow-wrap:anywhere]">
      {point.lat.toFixed(5)}, {point.lng.toFixed(5)}
    </a>
  );
}
