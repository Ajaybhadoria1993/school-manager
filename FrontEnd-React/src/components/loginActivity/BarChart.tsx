import { useState } from "react";
import { chartTime, chartTop, type Bar } from "../../utils/loginActivity";
import { Card } from "../ui/Card";

/**
 * Minutes as upright bars (no chart library): one colour, a light line at the top and the middle that say how much they are, and a bar
 * says itself when pointed at or reached by the keyboard. The whole column is the target, not only the bar.
 */
export function BarChart({ title, bars }: { title: string; bars: Bar[] }) {
  const [over, setOver] = useState<number | null>(null);
  const top = chartTop(Math.max(0, ...bars.map((b) => b.value)));
  // About eight names under the bars, however many bars there are.
  const every = Math.ceil(bars.length / 8);
  const at = over === null ? 0 : ((over + 0.5) / bars.length) * 100;

  return (
    <Card className="p-5">
      <figure aria-label={title}>
        <figcaption className="text-base font-semibold text-foreground">{title}</figcaption>
        <div className="relative mt-4 flex h-40 gap-2">
          <div aria-hidden className="relative w-14 shrink-0 text-right text-[11px] text-foreground-muted">
            <span className="absolute -top-2 right-0">{chartTime(top)}</span>
            <span className="absolute right-0 top-1/2 -translate-y-1/2">{chartTime(top / 2)}</span>
          </div>
          <div className="relative min-w-0 flex-1">
            <div aria-hidden className="absolute inset-x-0 top-0 border-t border-dashed border-border" />
            <div aria-hidden className="absolute inset-x-0 top-1/2 border-t border-dashed border-border" />
            <div aria-hidden className="absolute inset-x-0 bottom-0 border-t border-border" />
            <div className="relative flex h-full items-end gap-0.5">
              {bars.map((bar, i) => (
                <button
                  key={bar.key}
                  type="button"
                  aria-label={`${bar.label}: ${chartTime(bar.value)}`}
                  onMouseEnter={() => setOver(i)}
                  onMouseLeave={() => setOver(null)}
                  onFocus={() => setOver(i)}
                  onBlur={() => setOver(null)}
                  className="flex h-full min-w-0 flex-1 items-end justify-center rounded-t-md hover:bg-primary/5 focus-visible:bg-primary/10 focus-visible:outline-none"
                >
                  <span className="block w-full max-w-6 rounded-t-[4px] bg-primary" style={{ height: `${(bar.value / top) * 100}%`, minHeight: bar.value > 0 ? 2 : 0 }} />
                </button>
              ))}
            </div>
            {over !== null && bars[over] && (
              <div
                aria-hidden
                className="pointer-events-none absolute -top-9 z-10 whitespace-nowrap rounded-lg border border-border bg-surface px-2.5 py-1 text-xs shadow-card"
                style={{ left: `${at}%`, transform: `translateX(-${at}%)` }}
              >
                <span className="text-foreground-muted">{bars[over].label}</span> <span className="font-semibold text-foreground">{chartTime(bars[over].value)}</span>
              </div>
            )}
          </div>
        </div>
        <div aria-hidden className="mt-1.5 flex gap-0.5 pl-16 text-[11px] text-foreground-muted">
          {bars.map((bar, i) => (
            <span key={bar.key} className="min-w-0 flex-1 whitespace-nowrap text-center">
              {i % every === 0 ? bar.tick : ""}
            </span>
          ))}
        </div>
      </figure>
    </Card>
  );
}
