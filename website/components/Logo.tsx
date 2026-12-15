/** The mark from the logo files, with the name set as the app sets it. */
export function Logo({ light = false }: { light?: boolean }) {
  return (
    <span className="flex items-center gap-2.5">
      <img src="/site-brand/logo-mark.svg" alt="" width={40} height={40} className="size-10 rounded-xl border border-line bg-white" />
      <span className={`text-2xl font-bold tracking-tight ${light ? "text-white" : "text-navy"}`}>
        Edu<span className="text-orange">Centrex</span>
      </span>
    </span>
  );
}
