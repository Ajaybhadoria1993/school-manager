/**
 * A small form in a window: what the website does in its dialogs (cancel an expense, set a salary, a discount, the instalments...). The caller
 * says the boxes, the checks and what is sent; nothing is sent until Save, and the server's refusal is shown under its box or above the buttons.
 */
import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { colors, tones, type Tone } from '@/core/theme/theme';
import { refusalOf } from '@/features/students/admit/api';
import { AppButton } from './AppButton';
import { AppText } from './AppText';
import { AppTextInput } from './AppTextInput';
import {
  ChipsField,
  ChoiceField,
  DateField,
  ToggleRow,
  type Choice,
} from './forms';
import type { PageRoute } from '@/navigation/routes';
import { Icon, type IconName } from './Icon';
import { Note, Pill } from './kit';
import { SheetWindow } from './SheetWindow';
import { showToast } from './toast';

/** One line of a list in the form: an allowance, an instalment, a fee. */
export interface AskLine {
  /** The record it already is, when there is one. */
  id?: string;
  name: string;
  dueDate: string;
  amount: string;
  /** Money is on it: shown, not changed. */
  locked?: string;
}

export interface Answers {
  /** A tick is "yes" or ""; several choices are their ids joined by commas. */
  text: Record<string, string>;
  lines: AskLine[];
}

export type AskProblems = Record<string, string | undefined>;

export type AskField = { key: string; label: string } & (
  /** `picks`: ready words under the box; a tap fills it. */
  | {
      kind: 'text';
      max?: number;
      long?: boolean;
      example?: string;
      picks?: string[];
    }
  | { kind: 'number' | 'amount' | 'mobile'; example?: string }
  | { kind: 'date'; /** Days the calendar does not offer. */ off?: (day: string) => boolean }
  | { kind: 'choice'; options: Choice[]; clearable?: boolean }
  | { kind: 'many'; options: Choice[] }
  | { kind: 'tick' }
);

export interface AskLines {
  title: string;
  /** Said on the button that adds a line; none: lines are only changed. */
  add?: string;
  /** The server's name of the list ("allowances"), for its refusals ("allowances.0.name"). */
  path: string;
  name?: { label: string; example?: string };
  dueDate?: string;
  amount?: string;
  /** A line can be taken off (always so where one can be added). */
  remove?: boolean;
  /** A line can be moved up (sections). */
  move?: boolean;
  /** What a new line starts with. */
  blank?: Partial<AskLine>;
}

export interface AskRow {
  id: string;
  name: string;
  sub: string;
  tag: string;
  tone: Tone;
}

/** What there is to do once it is saved (Arrange periods after a teacher's leave is approved): the window says it is done and offers it, beside OK. */
export interface AskNext {
  title: string;
  note: string;
  label: string;
  icon: IconName;
  /** Worked out when the button is pressed. */
  go: () => PageRoute;
}

export interface AskSpec {
  title: string;
  /** What may be wrong, said first and in colour (a subject with no paper). */
  warn?: string;
  note?: string;
  /** What to know before answering that is read when the window opens (a teacher's periods on the days of a leave). */
  view?: React.ReactNode;
  /** What to know before answering, a line each (who else is on leave); `empty` is said when there is none. */
  list?: { title: string; empty: string; rows: AskRow[] };
  start?: Record<string, string>;
  startLines?: AskLine[];
  fields?: (v: Answers) => AskField[];
  lines?: (v: Answers) => AskLines | null;
  /** What a change of one box does to the rest (a way of paying fills in its instalments). */
  changed?: (key: string, v: Answers) => Answers;
  /** Worked out from the boxes, under them ("Salary a month: ₹35,000"). */
  sums?: (v: Answers) => [label: string, value: string][];
  check?: (v: Answers) => AskProblems;
  send: (v: Answers) => Promise<unknown>;
  /** Said when it is saved. */
  done: string;
  /** Offered in place of saying `done`; the window's owner opens the page (`onNext`). */
  next?: AskNext;
  save?: string;
  /** The button that leaves things as they are. */
  keep?: string;
  /** A second way out of the window (Remove discount, Use class fees). */
  extra?: { label: string; run: () => Promise<unknown>; done: string };
}

export const ticked = (v: Answers, key: string) => v.text[key] === 'yes';
export const manyOf = (v: Answers, key: string) =>
  (v.text[key] ?? '').split(',').filter(Boolean);

const digits = (text: string) => text.replace(/[^\d.]/g, '');

function LineBoxes({
  spec,
  line,
  index,
  problems,
  onChange,
  onRemove,
  onUp,
}: {
  spec: AskLines;
  line: AskLine;
  index: number;
  problems: AskProblems;
  onChange: (patch: Partial<AskLine>) => void;
  onRemove?: () => void;
  onUp?: () => void;
}) {
  const wrong = (box: string) => problems[`${spec.path}.${index}.${box}`];
  if (line.locked) {
    return (
      <View style={[styles.line, styles.locked]}>
        <View style={styles.row}>
          <Icon name="lock" size={15} color={colors.muted} />
          <AppText size={13} weight={600} style={styles.flex}>
            {line.name}
          </AppText>
          <AppText size={12} weight={700} color={tones.green[0]}>
            {line.locked}
          </AppText>
        </View>
      </View>
    );
  }
  return (
    <View style={styles.line}>
      <View style={styles.row}>
        <AppText
          size={12}
          weight={700}
          color={colors.muted}
          style={styles.flex}
        >
          {`${index + 1}.`}
        </AppText>
        {onUp && (
          <Pressable
            onPress={onUp}
            accessibilityRole="button"
            accessibilityLabel={`Move line ${index + 1} up`}
            hitSlop={8}
            style={styles.tool}
          >
            <AppText size={12.5} weight={700} color={colors.link}>
              Move up
            </AppText>
          </Pressable>
        )}
        {onRemove && (
          <Pressable
            onPress={onRemove}
            accessibilityRole="button"
            accessibilityLabel={`Remove line ${index + 1}`}
            hitSlop={8}
            style={styles.tool}
          >
            <AppText size={12.5} weight={700} color={colors.danger}>
              Remove
            </AppText>
          </Pressable>
        )}
      </View>
      {spec.name && (
        <AppTextInput
          label={spec.name.label}
          accessibilityLabel={`${spec.name.label} ${index + 1}`}
          value={line.name}
          maxLength={60}
          placeholder={spec.name.example}
          onChangeText={name => onChange({ name })}
          error={wrong('name')}
        />
      )}
      {spec.dueDate && (
        <DateField
          label={`${spec.dueDate} ${index + 1}`}
          value={line.dueDate}
          onChange={dueDate => onChange({ dueDate })}
          error={wrong('dueDate')}
        />
      )}
      {spec.amount && (
        <AppTextInput
          label={spec.amount}
          accessibilityLabel={`${spec.amount} ${index + 1}`}
          value={line.amount}
          keyboardType="decimal-pad"
          maxLength={10}
          onChangeText={t => onChange({ amount: digits(t) })}
          error={wrong('amount') ?? wrong('id')}
        />
      )}
    </View>
  );
}

export function AskWindow({
  spec,
  beside,
  onClose,
  onDone,
  onNext,
}: {
  spec: AskSpec;
  /** Under the title (the tags of the student it is about). */
  beside?: React.ReactNode;
  onClose: () => void;
  onDone?: () => void;
  /** Opens the page of `spec.next`. */
  onNext?: (to: PageRoute) => void;
}) {
  const client = useQueryClient();
  const [v, setV] = useState<Answers>({
    text: spec.start ?? {},
    lines: spec.startLines ?? [],
  });
  const [problems, setProblems] = useState<AskProblems>({});
  const [refused, setRefused] = useState<string | null>(null);

  const set = (key: string, value: string) =>
    setV(now => {
      const next = { ...now, text: { ...now.text, [key]: value } };
      return spec.changed ? spec.changed(key, next) : next;
    });
  const setLines = (change: (all: AskLine[]) => AskLine[]) =>
    setV(now => {
      const next = { ...now, lines: change(now.lines) };
      return spec.changed ? spec.changed('lines', next) : next;
    });

  const [saved, setSaved] = useState(false);
  const offered = onNext && spec.next;
  const finished = (said: string, more = false) => {
    if (!more) {
      showToast(said);
    }
    void client.invalidateQueries({ queryKey: ['page'] });
    void client.invalidateQueries({ queryKey: ['dashboard'] });
    void client.invalidateQueries({ queryKey: ['expenses'] });
    onDone?.();
    if (more) {
      setSaved(true);
    } else {
      onClose();
    }
  };
  const failed = (e: unknown) => {
    const r = refusalOf(e);
    const found: AskProblems = {};
    for (const d of r.details as { path?: string; message?: string }[]) {
      if (d.path && d.message && !found[d.path]) {
        found[d.path] = d.message;
      }
    }
    setProblems(found);
    // Said in words too: a refusal may be about a box this window does not have.
    setRefused(Object.values(found)[0] ?? r.message);
  };
  const save = useMutation({
    mutationFn: () => spec.send(v),
    onSuccess: () => finished(spec.done, !!offered),
    onError: failed,
  });
  const extra = useMutation({
    mutationFn: () => spec.extra!.run(),
    onSuccess: () => finished(spec.extra!.done),
    onError: failed,
  });
  const busy = save.isPending || extra.isPending;

  const fields = spec.fields?.(v) ?? [];
  const lines = spec.lines?.(v) ?? null;
  const send = () => {
    setRefused(null);
    const found = Object.fromEntries(
      Object.entries(spec.check?.(v) ?? {}).filter(([, said]) => said),
    );
    setProblems(found);
    const first = Object.keys(found)[0];
    if (first) {
      // A problem with no box of its own (the instalments do not add up) is said above the buttons.
      const boxed = (path: string) =>
        fields.some(f => f.key === path) || /\.\d+\./.test(path);
      setRefused(found[Object.keys(found).find(p => !boxed(p)) ?? ''] ?? null);
      return;
    }
    save.mutate();
  };

  if (saved && offered) {
    return (
      <SheetWindow title={offered.title} onClose={onClose}>
        <AppText size={13}>{offered.note}</AppText>
        <View style={styles.row}>
          <View style={styles.flex}>
            <AppButton title="OK" ghost onPress={onClose} />
          </View>
          <View style={styles.wide}>
            <AppButton
              title={offered.label}
              icon={offered.icon}
              onPress={() => {
                onClose();
                onNext(offered.go());
              }}
            />
          </View>
        </View>
      </SheetWindow>
    );
  }

  return (
    <SheetWindow
      title={spec.title}
      beside={beside}
      onClose={busy ? () => {} : onClose}
    >
      {spec.warn ? <Note text={spec.warn} /> : null}
      {spec.note ? <AppText size={13}>{spec.note}</AppText> : null}
      {spec.view}
      {spec.list && spec.list.rows.length === 0 ? (
        <AppText size={13} weight={600} color={colors.muted}>
          {spec.list.empty}
        </AppText>
      ) : null}
      {spec.list && spec.list.rows.length > 0 ? (
        <View style={styles.others}>
          <AppText size={13.5} weight={700}>
            {`${spec.list.title} (${spec.list.rows.length})`}
          </AppText>
          {spec.list.rows.map(row => (
            <View key={row.id} style={styles.other}>
              <View style={styles.flex}>
                <AppText size={13.5} weight={600} numberOfLines={1}>
                  {row.name}
                </AppText>
                <AppText size={12} color={colors.muted}>
                  {row.sub}
                </AppText>
              </View>
              <Pill text={row.tag} tone={row.tone} />
            </View>
          ))}
        </View>
      ) : null}
      {fields.map(f => {
        const value = v.text[f.key] ?? '';
        const error = problems[f.key];
        if (f.kind === 'choice') {
          return (
            <ChoiceField
              key={f.key}
              label={f.label}
              value={value}
              options={f.options}
              clearable={f.clearable}
              onChange={id => set(f.key, id)}
              error={error}
            />
          );
        }
        if (f.kind === 'many') {
          return (
            <ChipsField
              key={f.key}
              label={f.label}
              options={f.options}
              values={manyOf(v, f.key)}
              onChange={ids => set(f.key, ids.join(','))}
              error={error}
            />
          );
        }
        if (f.kind === 'date') {
          return (
            <DateField
              key={f.key}
              label={f.label}
              off={f.off}
              value={value}
              onChange={day => set(f.key, day)}
              error={error}
            />
          );
        }
        if (f.kind === 'tick') {
          return (
            <ToggleRow
              key={f.key}
              label={f.label}
              value={value === 'yes'}
              onChange={on => set(f.key, on ? 'yes' : '')}
            />
          );
        }
        const number = f.kind !== 'text';
        const box = (
          <AppTextInput
            key={f.key}
            label={f.label}
            value={value}
            placeholder={f.example}
            multiline={f.kind === 'text' && f.long}
            maxLength={
              f.kind === 'text' ? f.max ?? 200 : f.kind === 'mobile' ? 10 : 10
            }
            keyboardType={
              f.kind === 'amount'
                ? 'decimal-pad'
                : number
                ? 'number-pad'
                : 'default'
            }
            onChangeText={t => set(f.key, number ? digits(t) : t)}
            error={error}
          />
        );
        if (f.kind !== 'text' || !f.picks) {
          return box;
        }
        return (
          <View key={f.key} style={styles.picked}>
            {box}
            <View style={styles.picks}>
              {f.picks.map(words => {
                const on = value === words;
                return (
                  <Pressable
                    key={words}
                    onPress={() => set(f.key, words)}
                    accessibilityRole="button"
                    accessibilityLabel={words}
                    accessibilityState={{ selected: on }}
                    style={[styles.pick, on && styles.pickOn]}
                  >
                    <AppText
                      size={12.5}
                      weight={600}
                      color={on ? colors.white : colors.ink}
                    >
                      {words}
                    </AppText>
                  </Pressable>
                );
              })}
            </View>
          </View>
        );
      })}
      {lines && (
        <View style={styles.lines}>
          <AppText size={13.5} weight={700}>
            {lines.title}
          </AppText>
          {v.lines.map((line, i) => (
            <LineBoxes
              // A line has no name of its own until it is saved: its place is its key.
              key={line.id ?? `line-${i}`}
              spec={lines}
              line={line}
              index={i}
              problems={problems}
              onChange={patch =>
                setLines(all =>
                  all.map((l, at) => (at === i ? { ...l, ...patch } : l)),
                )
              }
              onRemove={
                lines.add || lines.remove
                  ? () => setLines(all => all.filter((_, at) => at !== i))
                  : undefined
              }
              onUp={
                lines.move && i > 0
                  ? () =>
                      setLines(all => {
                        const next = [...all];
                        [next[i - 1], next[i]] = [next[i], next[i - 1]];
                        return next;
                      })
                  : undefined
              }
            />
          ))}
          {lines.add && (
            <AppButton
              title={lines.add}
              icon="plus"
              ghost
              onPress={() =>
                setLines(all => [
                  ...all,
                  { name: '', dueDate: '', amount: '', ...lines.blank },
                ])
              }
            />
          )}
        </View>
      )}
      {(spec.sums?.(v) ?? []).map(([label, value]) => (
        <View key={label} style={styles.sum}>
          <AppText size={13} weight={600} style={styles.flex}>
            {label}
          </AppText>
          <AppText size={14} weight={800}>
            {value}
          </AppText>
        </View>
      ))}
      {refused && <Note text={refused} tone="red" />}
      {spec.extra && (
        <AppButton
          title={spec.extra.label}
          ghost
          loading={extra.isPending}
          disabled={busy}
          onPress={() => {
            setRefused(null);
            extra.mutate();
          }}
        />
      )}
      <View style={styles.row}>
        <View style={styles.flex}>
          <AppButton
            title={spec.keep ?? 'Cancel'}
            ghost
            disabled={busy}
            onPress={onClose}
          />
        </View>
        <View style={styles.flex}>
          <AppButton
            title={spec.save ?? 'Save'}
            icon="check"
            loading={save.isPending}
            disabled={busy}
            onPress={send}
          />
        </View>
      </View>
    </SheetWindow>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  wide: { flex: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  lines: { gap: 10 },
  others: { gap: 6 },
  other: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
  },
  picked: { gap: 8 },
  picks: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pick: {
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  pickOn: { backgroundColor: '#1b46b4', borderColor: '#1b46b4' },
  line: {
    gap: 8,
    padding: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
  },
  locked: { backgroundColor: '#f1f5f9' },
  tool: { minHeight: 28, justifyContent: 'center', paddingHorizontal: 4 },
  sum: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 14,
    backgroundColor: tones.blue[1],
  },
});
