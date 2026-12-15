/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Base URL of the API, e.g. "/api/v1" (dev proxy) or "https://api.example.com/api/v1". */
  readonly VITE_API_BASE_URL?: string;
  /** OAuth client ID for "Sign in with Google". Empty = the button is not shown. */
  readonly VITE_GOOGLE_CLIENT_ID?: string;
  /** Cloudflare Turnstile site key. Empty = no captcha. */
  readonly VITE_TURNSTILE_SITE_KEY?: string;
  /** Google Maps JavaScript API key for the live map. Empty = the Leaflet / OpenStreetMap fallback. */
  readonly VITE_GOOGLE_MAPS_API_KEY?: string;
  /** Google Cloud Map ID (the live map's pins need one). Empty = Google's "DEMO_MAP_ID", for trials only. */
  readonly VITE_GOOGLE_MAP_ID?: string;
  /** Leaflet fallback: tile URL (with {z}/{x}/{y}) and its credit line. */
  readonly VITE_MAP_TILE_URL?: string;
  readonly VITE_MAP_ATTRIBUTION?: string;
}

/** Google Identity Services, added by components/shared/GoogleButton. */
interface Window {
  google?: {
    accounts: {
      id: {
        initialize(options: { client_id: string; callback: (response: { credential: string }) => void }): void;
        renderButton(parent: HTMLElement, options: Record<string, unknown>): void;
      };
    };
  };
  /** Cloudflare Turnstile, added by components/shared/Turnstile. */
  turnstile?: {
    render(
      parent: HTMLElement,
      options: {
        sitekey: string;
        size?: "normal" | "flexible" | "compact";
        theme?: "light" | "dark" | "auto";
        callback: (token: string) => void;
        "expired-callback"?: () => void;
        "error-callback"?: () => void;
      }
    ): string;
    remove(id: string): void;
  };
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
