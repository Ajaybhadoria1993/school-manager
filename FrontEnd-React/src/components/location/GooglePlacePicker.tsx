import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { AdvancedMarker, APIProvider, Map as GoogleMap, useMap, useMapsLibrary } from "@vis.gl/react-google-maps";
import { Search } from "lucide-react";
import { GOOGLE_MAP_ID, GOOGLE_MAPS_KEY } from "../transport/mapConfig";
import type { GeoPoint, GooglePart } from "../../types/location";
import { cn } from "../../utils/helpers";

/** Where the map opens with no pin yet: the middle of India, zoomed out. */
const INDIA: GeoPoint = { lat: 22.5, lng: 79 };
/** Close enough to see the gate of a school. */
const PIN_ZOOM = 17;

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

type AuthWindow = Window & { gm_authFailure?: () => void };

interface Suggestion {
  id: string;
  name: string;
  address: string;
  prediction: google.maps.places.PlacePrediction;
}

/** The search box with Google's suggestions under it: each with the place's name and its address. */
function PlaceSearch({ id, onChosen }: { id: string; onChosen: (point: GeoPoint, parts: GooglePart[]) => void }) {
  const places = useMapsLibrary("places");
  const [text, setText] = useState("");
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [problem, setProblem] = useState<string | null>(null);
  // One session covers the typing and the pick after it, which is how Google charges for a search.
  const session = useRef<google.maps.places.AutocompleteSessionToken>(undefined);
  const wanted = useRef("");

  useEffect(() => {
    const input = text.trim();
    wanted.current = input;
    if (!places || input.length < 3 || !open) return;
    const timer = setTimeout(async () => {
      session.current ??= new places.AutocompleteSessionToken();
      try {
        const { suggestions: found } = await places.AutocompleteSuggestion.fetchAutocompleteSuggestions({
          input,
          includedRegionCodes: ["in"],
          language: "en",
          region: "in",
          sessionToken: session.current,
        });
        if (wanted.current !== input) return;
        setProblem(found.length === 0 ? "Nothing found. Try the area or a landmark near your school." : null);
        setActive(-1);
        setSuggestions(
          found.flatMap(({ placePrediction: p }) => (p ? [{ id: p.placeId, name: p.mainText?.text ?? p.text.text, address: p.secondaryText?.text ?? "", prediction: p }] : []))
        );
      } catch {
        setSuggestions([]);
        setProblem("Search is not working right now. Tap the map or use your location instead.");
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [text, open, places]);

  async function choose(suggestion: Suggestion) {
    setOpen(false);
    setText([suggestion.name, suggestion.address].filter(Boolean).join(", "));
    try {
      const place = suggestion.prediction.toPlace();
      await place.fetchFields({ fields: ["location", "addressComponents"] });
      session.current = undefined;
      if (!place.location) return;
      onChosen(
        { lat: place.location.lat(), lng: place.location.lng() },
        (place.addressComponents ?? []).map((c) => ({ types: c.types, text: c.longText ?? "" }))
      );
    } catch {
      setProblem("Could not open that place. Try again, or tap the map.");
      setOpen(true);
    }
  }

  const shown = open && text.trim().length >= 3 && (suggestions.length > 0 || problem !== null);
  const listId = `${id}-suggestions`;

  return (
    <div className="relative min-w-0 flex-1">
      <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-foreground-muted" aria-hidden />
      <input
        id={`${id}-search`}
        type="text"
        role="combobox"
        aria-label="Search for your school, area or landmark"
        aria-expanded={shown}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={shown && active >= 0 ? `${listId}-${active}` : undefined}
        autoComplete="off"
        placeholder="Search school, area or landmark"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setOpen(true);
          if (e.target.value.trim().length < 3) {
            setSuggestions([]);
            setProblem(null);
          }
        }}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => {
          // Enter picks a suggestion; it must never send the whole form.
          if (e.key === "Enter") {
            e.preventDefault();
            const chosen = suggestions[active] ?? suggestions[0];
            if (shown && chosen) void choose(chosen);
          } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            setOpen(true);
            const step = e.key === "ArrowDown" ? 1 : -1;
            if (suggestions.length > 0) setActive((i) => (i < 0 && step < 0 ? suggestions.length - 1 : (i + step + suggestions.length) % suggestions.length));
          } else if (e.key === "Escape") {
            setOpen(false);
          }
        }}
        className="h-11 w-full rounded-xl border border-border bg-surface pl-9 pr-3 text-sm text-foreground outline-none transition-colors placeholder:text-foreground-muted focus:border-primary"
      />
      {shown && (
        <div className="absolute left-0 right-0 top-full z-20 mt-1 overflow-hidden rounded-xl border border-border bg-surface shadow-raised">
          <ul id={listId} role="listbox" aria-label="Places found" className="max-h-72 overflow-y-auto">
            {suggestions.map((s, i) => (
              <li
                key={s.id}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === active}
                // Keeps the box focused, so the list is still there when the click arrives.
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => void choose(s)}
                onMouseEnter={() => setActive(i)}
                className={cn("cursor-pointer px-3 py-2", i === active && "bg-primary-soft")}
              >
                <span className="block text-sm font-semibold text-foreground">{s.name}</span>
                {s.address && <span className="block text-xs text-foreground-muted">{s.address}</span>}
              </li>
            ))}
          </ul>
          {problem && (
            <p role="status" className="px-3 py-2 text-xs text-foreground-muted">
              {problem}
            </p>
          )}
          <p className="border-t border-border px-3 py-1 text-right text-[11px] text-foreground-muted">Powered by Google</p>
        </div>
      )}
    </div>
  );
}

/** Moves the map to a place chosen by search or location; a pin moved by hand leaves the map where it is. */
function Camera({ focus }: { focus: { point: GeoPoint; n: number } | null }) {
  const map = useMap();
  useEffect(() => {
    if (!map || !focus) return;
    map.panTo(focus.point);
    map.setZoom(PIN_ZOOM);
  }, [map, focus]);
  return null;
}

function Picker({ id, point, gps, onPoint, onChosen, onFound, onFail, locateButton }: PickerProps) {
  const geocoding = useMapsLibrary("geocoding");
  const [focus, setFocus] = useState<{ point: GeoPoint; n: number } | null>(null);
  // Each choice has a number: the address of an older one, answering late, is dropped.
  const latest = useRef(0);
  const handled = useRef(0);
  const found = useRef(onFound);
  useEffect(() => {
    found.current = onFound;
  });
  useEffect(
    () => () => {
      latest.current += 1;
    },
    []
  );

  const addressAt = useCallback(
    async (at: GeoPoint, replace: boolean) => {
      const turn = ++latest.current;
      if (!geocoding) return;
      try {
        const { results } = await new geocoding.Geocoder().geocode({ location: at, language: "en" });
        if (turn !== latest.current) return;
        // Plus codes ("7JCJ+2X") are no address. The parts of all results together: the first often lacks the PIN code or district.
        const parts = results.filter((r) => !r.types.includes("plus_code")).flatMap((r) => r.address_components);
        found.current(
          parts.map((c) => ({ types: c.types, text: c.long_name })),
          replace
        );
      } catch {
        // The pin is kept; the address can be typed.
      }
    },
    [geocoding]
  );

  useEffect(() => {
    if (!gps || gps.n === handled.current || !geocoding) return;
    handled.current = gps.n;
    setFocus(gps);
    void addressAt(gps.point, true);
  }, [gps, geocoding, addressAt]);

  function moved(at: GeoPoint) {
    onPoint(at);
    void addressAt(at, false);
  }

  useEffect(() => {
    const w = window as AuthWindow;
    w.gm_authFailure = onFail;
    return () => {
      if (w.gm_authFailure === onFail) delete w.gm_authFailure;
    };
  }, [onFail]);

  return (
    <>
      <div className="flex flex-col gap-2 @md:flex-row">
        <PlaceSearch
          id={id}
          onChosen={(at, parts) => {
            latest.current += 1;
            setFocus({ point: at, n: latest.current });
            onChosen(at, parts);
          }}
        />
        {locateButton}
      </div>
      <div className="h-64 overflow-hidden rounded-xl border border-border sm:h-80 @3xl:h-auto @3xl:min-h-80 @3xl:flex-1" role="region" aria-label="Map to set your school's location">
        <GoogleMap
          mapId={GOOGLE_MAP_ID}
          defaultCenter={point ?? INDIA}
          defaultZoom={point ? PIN_ZOOM : 4}
          // A long form: one finger (or the wheel) scrolls the page; two fingers (or Ctrl) move the map.
          gestureHandling="cooperative"
          clickableIcons={false}
          streetViewControl={false}
          mapTypeControl
          fullscreenControl
          onClick={(e) => e.detail.latLng && moved(e.detail.latLng)}
          style={{ width: "100%", height: "100%" }}
        >
          <Camera focus={focus} />
          {point && (
            <AdvancedMarker
              position={point}
              draggable
              title="Drag to your school's exact spot"
              onDragEnd={(e) => e.latLng && moved({ lat: e.latLng.lat(), lng: e.latLng.lng() })}
            />
          )}
        </GoogleMap>
      </div>
    </>
  );
}

/** Search box, map and pin, on Google Maps. */
export function GooglePlacePicker(props: PickerProps) {
  return (
    <APIProvider apiKey={GOOGLE_MAPS_KEY} region="IN" language="en" onError={props.onFail}>
      <Picker {...props} />
    </APIProvider>
  );
}
