import { useGetSpeedingQuery } from "../../redux/api/transportApi";
import { getApiError } from "../../utils/apiErrors";
import { formatDate } from "../../utils/helpers";
import { indiaTime, mapLink } from "../../utils/tracking";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";

const DAYS = 7;
/** A new stretch of speeding shows on an open page within this long. */
const REFRESH_MS = 30_000;

/** Which vehicles went over their speed limit in the last week: the day, each time with its top speed, and where that was. */
export function SpeedingCard() {
  const res = useGetSpeedingQuery({ days: DAYS }, { pollingInterval: REFRESH_MS, skipPollingIfUnfocused: true });
  const items = res.data?.data.items ?? [];

  return (
    <section aria-label={`Speeding, last ${DAYS} days`}>
      <Card className="space-y-3 p-4">
        <h2 className="text-base font-bold text-foreground">Speeding, last {DAYS} days</h2>
        {res.error ? (
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the speeding record."}</p>
            <Button variant="outline" size="sm" onClick={() => void res.refetch()}>
              Try again
            </Button>
          </div>
        ) : !res.data ? (
          <p className="text-sm text-foreground-muted">Loading…</p>
        ) : items.length === 0 ? (
          <p className="text-sm text-foreground-muted">No vehicle went over its speed limit.</p>
        ) : (
          <ul className="max-h-80 space-y-3 overflow-y-auto">
            {items.map((day) => (
              <li key={`${day.vehicleId}-${day.date}`} className="rounded-xl bg-surface-muted p-3">
                <p className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="font-bold text-foreground">{day.number}</span>
                  <span className="text-foreground-muted">{formatDate(day.date)}</span>
                  <Badge tone="danger">
                    top {Math.round(day.topSpeedKmph)} km/h, limit {day.limitKmph}
                  </Badge>
                </p>
                <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-foreground-muted">
                  {day.spells.map((s) => (
                    <li key={s.from}>
                      {indiaTime(s.from)}: {Math.round(s.topSpeedKmph)} km/h{" "}
                      <a className="font-semibold text-primary-deep underline" href={mapLink(s.lat, s.lng)} target="_blank" rel="noreferrer">
                        Where
                      </a>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </section>
  );
}
