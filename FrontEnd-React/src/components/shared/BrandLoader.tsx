/**
 * The EduCentrex mark (cap, heart and open book) that waits with the user, as in the mobile app: while the app opens and while signing in
 * (2026-12-10, the owner). The file is the app's `assets/image/School_Mob_Loading.svg` (change both together), breathing gently.
 */
export function BrandLoader({ label = "Loading" }: { label?: string }) {
  return (
    <span role="status" aria-label={label} className="flex size-28 items-center justify-center rounded-[2rem] bg-surface shadow-card">
      <img src="/brand/loading.svg" alt="" width={108} height={64} className="brand-beat h-auto w-[82%]" />
    </span>
  );
}
