// Nutrition (FR-1.1 targets, FR-1.2 progress compared week to week). Every figure is an estimate.
import { useState } from 'react';
import { View, useWindowDimensions } from 'react-native';
import { router } from 'expo-router';
import { Button, Card, Empty, Field, Loading, Meter, Notice, Screen, Section, T } from '@/components/ui';
import { api } from '@/lib/api';
import { useApi } from '@/lib/useApi';
import { dayName, shortDate } from '@/lib/format';
import { NOT_MEDICAL } from '@/lib/meta';
import { colors, space } from '@/theme';

type Targets = { kcal: number; protein: number; fibre: number; custom: boolean };
type Day = { date: string; kcal: number; protein: number; carbs: number; fat: number; fibre: number };
type Week = { weekStart: string; daysLogged: number; meals: number; perDay: { kcal: number; protein: number; carbs: number; fat: number; fibre: number } };
type Summary = {
  targets: Targets;
  planned: Day[];
  plannedAvg: { kcal: number; protein: number; fibre: number } | null;
  history: Week[];
  thisWeek: Week;
  lastWeek: Week;
  source: string;
};

const GOALS = [
  { key: 'kcal', label: 'Calories', unit: 'kcal' },
  { key: 'protein', label: 'Protein', unit: 'g' },
  { key: 'fibre', label: 'Fibre', unit: 'g' },
] as const;

function change(now: number, before: number) {
  if (!before) return null;
  const d = now - before;
  if (Math.abs(d) < Math.max(1, before * 0.03)) return 'about the same as last week';
  return `${d > 0 ? 'up' : 'down'} ${Math.abs(d)} on last week`;
}

export default function Nutrition() {
  const { data, error, loading, reload } = useApi<Summary>('/api/nutrition');
  const { width } = useWindowDimensions();
  const wide = width >= 900;
  const [form, setForm] = useState({ kcal: '', protein: '', fibre: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const targetsKey = data ? `${data.targets.kcal}|${data.targets.protein}|${data.targets.fibre}` : null;
  const [formFor, setFormFor] = useState<string | null>(null);
  if (data && targetsKey !== formFor) {
    setFormFor(targetsKey);
    setForm({ kcal: String(data.targets.kcal), protein: String(data.targets.protein), fibre: String(data.targets.fibre) });
  }

  const save = async (reset = false) => {
    setBusy(true);
    setErrors({});
    setSaved(null);
    try {
      const num = (v: string) => (v.trim() === '' ? null : Math.round(Number(v)));
      await api('/api/me/nutrition-targets', { method: 'PUT', body: reset ? { kcal: null, protein: null, fibre: null } : { kcal: num(form.kcal), protein: num(form.protein), fibre: num(form.fibre) } });
      setSaved(reset ? 'Back to the UK reference intakes.' : 'Targets saved.');
      await reload();
    } catch (e: any) {
      setErrors(e.fields ?? { body: e.message });
    } finally {
      setBusy(false);
    }
  };

  if (loading && !data) return <Screen title="Nutrition" back><Loading /></Screen>;
  if (!data) return <Screen title="Nutrition" back><Notice tone="error">{error ?? 'Could not load nutrition.'}</Notice></Screen>;

  const t = data.targets;
  const eaten = data.thisWeek?.daysLogged ? data.thisWeek.perDay : null;
  const before = data.lastWeek?.daysLogged ? data.lastWeek.perDay : null;

  return (
    <Screen title="Nutrition" intro="Estimates per serving from your planned meals, against your daily targets." back wide={wide}>
      <View style={{ flexDirection: wide ? 'row' : 'column', gap: space.xl, alignItems: 'flex-start' }}>
        <View style={{ flex: 1, width: '100%' }}>
          <Section title="This week's plan, per day">
            {data.planned.length ? (
              <Card>
                {data.planned.map((d, i) => (
                  <View key={d.date} style={{ paddingVertical: space.sm, borderTopWidth: i ? 1 : 0, borderColor: colors.line }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 }}>
                      <T v="smallStrong">{dayName(d.date, true)}</T>
                      <T v="small" color={colors.inkSoft} tabular>
                        {d.kcal} kcal, {d.protein} g protein, {d.fibre} g fibre
                      </T>
                    </View>
                    <Meter value={d.kcal} max={t.kcal} label={`${dayName(d.date, true)}: ${d.kcal} of ${t.kcal} kcal`} />
                  </View>
                ))}
                <T v="tiny" color={colors.inkSoft} style={{ marginTop: space.sm }}>
                  Planned meals cover lunch and dinner. Breakfast, snacks and drinks aren&apos;t counted, so a day under target is expected.
                </T>
              </Card>
            ) : (
              <Empty title="No plan this week" body="Plan your week to see what it adds up to." action={<Button label="Go to plan" onPress={() => router.push('/plan')} />} />
            )}
          </Section>

          <Section title="What you've eaten">
            <Card>
              {GOALS.map((g, i) => {
                const now = eaten ? eaten[g.key] : 0;
                const diff = eaten && before ? change(now, before[g.key]) : null;
                return (
                  <View key={g.key} style={{ paddingVertical: space.sm, borderTopWidth: i ? 1 : 0, borderColor: colors.line }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 }}>
                      <T v="smallStrong">{g.label}</T>
                      <T v="small" tabular>
                        {eaten ? `${now} of ${t[g.key]} ${g.unit} a day` : `Target ${t[g.key]} ${g.unit} a day`}
                      </T>
                    </View>
                    <Meter value={now} max={t[g.key]} label={`${g.label}: ${now} of ${t[g.key]} ${g.unit}`} />
                    {diff ? (
                      <T v="tiny" color={colors.inkSoft} style={{ marginTop: 4 }}>
                        {diff}
                      </T>
                    ) : null}
                  </View>
                );
              })}
              <T v="tiny" color={colors.inkSoft} style={{ marginTop: space.sm }}>
                {eaten
                  ? `Average over the ${data.thisWeek.daysLogged} day${data.thisWeek.daysLogged === 1 ? '' : 's'} you cooked or ate leftovers this week.`
                  : 'Tap "Cooked it" on a meal and it counts here, with its leftovers on the day you eat them.'}
              </T>
            </Card>
          </Section>

          <Section title="Week by week">
            <Card>
              <View style={{ flexDirection: 'row', paddingBottom: space.xs }} accessibilityRole="header">
                <T v="tiny" color={colors.inkSoft} style={{ flex: 1.4 }}>Week of</T>
                <T v="tiny" color={colors.inkSoft} style={{ flex: 1, textAlign: 'right' }}>kcal/day</T>
                <T v="tiny" color={colors.inkSoft} style={{ flex: 1, textAlign: 'right' }}>Protein</T>
                <T v="tiny" color={colors.inkSoft} style={{ flex: 1, textAlign: 'right' }}>Fibre</T>
                <T v="tiny" color={colors.inkSoft} style={{ flex: 0.8, textAlign: 'right' }}>Days</T>
              </View>
              {[...data.history].reverse().map((w) => (
                <View key={w.weekStart} style={{ flexDirection: 'row', paddingVertical: 6, borderTopWidth: 1, borderColor: colors.line }}>
                  <T v="small" style={{ flex: 1.4 }}>{shortDate(w.weekStart)}</T>
                  <T v="small" tabular style={{ flex: 1, textAlign: 'right' }}>{w.daysLogged ? w.perDay.kcal : '–'}</T>
                  <T v="small" tabular style={{ flex: 1, textAlign: 'right' }}>{w.daysLogged ? `${w.perDay.protein} g` : '–'}</T>
                  <T v="small" tabular style={{ flex: 1, textAlign: 'right' }}>{w.daysLogged ? `${w.perDay.fibre} g` : '–'}</T>
                  <T v="small" tabular color={colors.inkSoft} style={{ flex: 0.8, textAlign: 'right' }}>{w.daysLogged}</T>
                </View>
              ))}
            </Card>
          </Section>
        </View>

        <View style={{ width: wide ? 300 : '100%' }}>
          <Section title="Daily targets">
            <Card>
              {saved ? <Notice style={{ marginBottom: space.md }}>{saved}</Notice> : null}
              {errors.body ? <Notice tone="error" style={{ marginBottom: space.md }}>{errors.body}</Notice> : null}
              <Field label="Calories (kcal)" value={form.kcal} onChangeText={(v) => setForm((f) => ({ ...f, kcal: v.replace(/\D/g, '') }))} keyboardType="number-pad" error={errors.kcal} />
              <Field label="Protein (g)" value={form.protein} onChangeText={(v) => setForm((f) => ({ ...f, protein: v.replace(/\D/g, '') }))} keyboardType="number-pad" error={errors.protein} />
              <Field label="Fibre (g)" value={form.fibre} onChangeText={(v) => setForm((f) => ({ ...f, fibre: v.replace(/\D/g, '') }))} keyboardType="number-pad" error={errors.fibre} />
              <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
                <Button label="Save targets" small onPress={() => save(false)} loading={busy} />
                {t.custom ? <Button label="Use UK reference" kind="quiet" small onPress={() => save(true)} /> : null}
              </View>
              <T v="tiny" color={colors.inkSoft} style={{ marginTop: space.md }}>
                {t.custom ? 'Your own targets.' : 'UK reference intakes for an adult: 2,000 kcal, 50 g protein, 30 g fibre.'}
              </T>
            </Card>
          </Section>
          <T v="tiny" color={colors.inkSoft} style={{ marginTop: space.lg }}>
            {`How it's worked out: ${data.source}. Ingredient weights are read from recipe measures like "2 tbsp" or "400g", so treat every number as a rough guide.`}
          </T>
          <T v="tiny" color={colors.inkSoft} style={{ marginTop: space.sm }}>
            {NOT_MEDICAL}
          </T>
        </View>
      </View>
    </Screen>
  );
}
