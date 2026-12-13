import { BrandLoader } from "./BrandLoader";

/** The full-screen wait: shown while a page loads or the saved session is being checked. */
export function PageSpinner() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background">
      <BrandLoader />
    </div>
  );
}
