import type { Shot as ShotType } from "@/lib/features";

/** A real screen of the app, in a browser window or a phone. */
export function Shot({ shot, caption = true, priority = false, className = "" }: { shot: ShotType; caption?: boolean; priority?: boolean; className?: string }) {
  const loading = priority ? "eager" : "lazy";
  if (shot.phone) {
    return (
      <figure className={`mx-auto w-full max-w-[270px] ${className}`}>
        <div className="overflow-hidden rounded-[2.2rem] border-[9px] border-ink bg-white shadow-2xl shadow-navy/20">
          <img src={shot.src} alt={shot.alt} width={780} height={1688} loading={loading} className="h-auto w-full" />
        </div>
        {caption && <figcaption className="mt-3 text-center text-sm text-muted">{shot.caption}</figcaption>}
      </figure>
    );
  }
  return (
    <figure className={className}>
      <div className="overflow-hidden rounded-2xl border border-line bg-white shadow-2xl shadow-navy/10">
        <div className="flex items-center gap-1.5 border-b border-line bg-canvas px-4 py-2.5" aria-hidden>
          <span className="size-2.5 rounded-full bg-[#f87171]" />
          <span className="size-2.5 rounded-full bg-[#fbbf24]" />
          <span className="size-2.5 rounded-full bg-[#4ade80]" />
          <span className="ml-3 rounded-md bg-white px-3 text-xs text-muted">educentrex.in</span>
        </div>
        {/* The picture opens at full size, to read its numbers on a small screen. */}
        <a href={shot.src} target="_blank" rel="noopener" aria-label={`Open full size: ${shot.alt}`}>
          <img src={shot.src} alt={shot.alt} width={1600} height={1000} loading={loading} className="h-auto w-full" />
        </a>
      </div>
      {caption && <figcaption className="mt-3 text-center text-sm text-muted">{shot.caption}</figcaption>}
    </figure>
  );
}
