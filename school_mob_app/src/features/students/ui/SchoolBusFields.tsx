/**
 * The school bus of a student (same as the website's School bus card; 2026-12-15, owner): a switch "School bus needed", then the route chosen
 * from the school's open routes (with the bus number), and under it the stops the route has, as written. No boarding stop is asked: the
 * school tells the family where the bus stops and the parent follows the bus on the map. Used when a student is admitted and on the page of
 * a student already in the school. Not shown while the school has no route and the child has no bus.
 */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { colors } from '@/core/theme/theme';
import { AppText } from '@/shared/ui/AppText';
import { ChoiceField, ToggleRow } from '@/shared/ui/forms';
import type { BusChoice } from '../model';
import { studentsApi } from '../api';

export function SchoolBusFields({
  on,
  routeId,
  error,
  onChange,
  source,
}: {
  on: boolean;
  routeId: string;
  error?: string | null;
  onChange: (next: { on: boolean; routeId: string }) => void;
  /** Where the routes come from; the students' list when none is given (teachers and staff pass their own). */
  source?: { key: string; load: () => Promise<BusChoice[]> };
}) {
  const choices = useQuery({
    queryKey: [source?.key ?? 'students', 'bus-choices'],
    queryFn: source?.load ?? studentsApi.busChoices,
    staleTime: 60_000,
  });
  const routes = choices.data ?? [];
  if (!on && routes.length === 0) {
    return null;
  }
  const options = routes.map(r => ({
    id: r.id,
    label: r.vehicle ? `${r.name} · ${r.vehicle}` : r.name,
  }));
  // A route closed since stays shown as saved.
  const saved =
    routeId && !choices.isPending && !routes.some(r => r.id === routeId)
      ? [{ id: routeId, label: 'Route chosen earlier' }]
      : [];
  const stops = routes.find(r => r.id === routeId)?.stops ?? [];
  return (
    <View style={styles.box}>
      <ToggleRow
        label="School bus needed"
        value={on}
        onChange={next => onChange({ on: next, routeId: next ? routeId : '' })}
      />
      {on && (
        <ChoiceField
          label="Route *"
          value={routeId}
          options={[...saved, ...options]}
          placeholder={choices.isPending ? 'Loading…' : 'Choose the route'}
          error={error}
          onChange={id => onChange({ on: true, routeId: id })}
        />
      )}
      {on && stops.length > 0 && (
        <View style={styles.stops} accessibilityLabel="Stops on this route">
          <AppText size={12.5} weight={700}>
            Stops
          </AppText>
          {stops.map((s, i) => (
            <AppText key={`${i}-${s}`} size={13} color={colors.muted}>
              {`${i + 1}. ${s}`}
            </AppText>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 12 },
  stops: { gap: 4 },
});
