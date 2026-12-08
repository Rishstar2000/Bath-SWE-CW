import { useState } from 'react';
import { Pressable, View, Platform, useWindowDimensions } from 'react-native';
import { Button, Card, Chip, Empty, Field, Loading, Meter, Notice, Screen, Section, Segmented, T } from '@/components/ui';
import { weeklyPence } from '@/components/profileForm';
import { api } from '@/lib/api';
import { useApi } from '@/lib/useApi';
import { useAuth } from '@/lib/auth';
import { dayDate, money, shortDate, todayIso } from '@/lib/format';
import { CHAINS, chainName } from '@/lib/meta';
import { colors, radius, space } from '@/theme';

type Entry = { id: string; amountPence: number; description: string; chain: string | null; date: string };
type Budget = { weekStart: string; weekEnd: string; weeklyLimitPence: number; spentPence: number; remainingPence: number; entries: Entry[]; history: { weekStart: string; spentPence: number }[] };

const focusRing = {} // focus ring comes from global.css :focus-visible;

// Weekly spend for the last 8 weeks against the budget line. One series: no legend.
// Over-budget bars are beetroot AND carry an "over" label, so colour is never the only cue.
function HistoryChart({ history, limit }: { history: Budget['history']; limit: number }) {
  const [sel, setSel] = useState(history.length - 1);
  const wideLabels = useWindowDimensions().width >= 600;
  const H = 132;
  const max = Math.max(limit * 1.15, ...history.map((h) => h.spentPence), 1);
  const y = (v: number) => (v / max) * H;
  const cur = history[sel];
  return (
    <View>
      <View style={{ height: H, flexDirection: 'row', alignItems: 'flex-end', gap: 2, position: 'relative' }}>
        <View style={{ position: 'absolute', left: 0, right: 0, bottom: y(limit), borderTopWidth: 1.5, borderStyle: 'dashed', borderColor: colors.inkSoft }} />
        <T v="tiny" color={colors.inkSoft} style={{ position: 'absolute', right: 0, bottom: y(limit) + 3 }} tabular>
          Budget {money(limit)}
        </T>
        {history.map((h, i) => {
          const over = h.spentPence > limit;
          const on = i === sel;
          return (
            <Pressable
              key={h.weekStart}
              onPress={() => setSel(i)}
              onHoverIn={() => setSel(i)}
              accessibilityRole="button"
              accessibilityLabel={`Week of ${shortDate(h.weekStart)}: ${money(h.spentPence)} spent${over ? ', over budget' : ''}`}
              style={({ focused }: any) => [{ flex: 1, height: '100%', justifyContent: 'flex-end', alignItems: 'center' }, focused && focusRing]}>
              {over ? (
                <T v="tiny" color={colors.beet} style={{ marginBottom: 2 }}>
                  over
                </T>
              ) : null}
              <View
                style={{
                  width: '62%',
                  maxWidth: 28,
                  height: Math.max(2, y(h.spentPence)),
                  backgroundColor: over ? colors.beet : on ? colors.ink : '#9AA09C',
                  borderTopLeftRadius: 4,
                  borderTopRightRadius: 4,
                }}
              />
            </Pressable>
          );
        })}
      </View>
      <View style={{ height: 1, backgroundColor: colors.line }} />
      <View style={{ flexDirection: 'row', gap: 2, marginTop: 6 }}>
        {history.map((h, i) => (
          <T key={h.weekStart} v="tiny" color={i === sel ? colors.ink : colors.inkSoft} style={{ flex: 1, textAlign: 'center' }}>
            {i === history.length - 1 ? 'Now' : wideLabels ? shortDate(h.weekStart) : shortDate(h.weekStart).split(' ')[0]}
          </T>
        ))}
      </View>
      <T v="small" style={{ marginTop: space.md }} tabular>
        {`Week of ${shortDate(cur.weekStart)}: ${money(cur.spentPence)} spent, ${cur.spentPence > limit ? `${money(cur.spentPence - limit)} over` : `${money(limit - cur.spentPence)} under`} budget.`}
      </T>
    </View>
  );
}

export default function BudgetScreen() {
  const { user, setUser } = useAuth();
  const { data, setData, error, loading, refreshing, refresh } = useApi<Budget>('/api/budget');
  const [editing, setEditing] = useState(false);
  const [limit, setLimit] = useState('');
  const [period, setPeriod] = useState<'week' | 'month'>('week');
  const [amount, setAmount] = useState('');
  const [desc, setDesc] = useState('');
  const [chain, setChain] = useState<string | null>(user?.preferredChain ?? null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);

  if (loading) return <Screen title="Budget"><Loading /></Screen>;
  if (!data) return <Screen title="Budget"><Notice tone="error">{error ?? 'Could not load your budget'}</Notice></Screen>;

  const saveLimit = async () => {
    setBusy('limit');
    setErrors({});
    try {
      const res = await api<Budget>('/api/budget', { method: 'PUT', body: { weeklyLimitPence: weeklyPence(limit, period) } });
      setData(res);
      if (user) setUser({ ...user, weeklyBudgetPence: res.weeklyLimitPence });
      setEditing(false);
    } catch (e: any) {
      setErrors({ limit: e.fields?.weeklyLimitPence ?? e.message });
    } finally {
      setBusy(null);
    }
  };

  const addSpend = async () => {
    setBusy('spend');
    setErrors({});
    try {
      const res = await api<{ budget: Budget }>('/api/budget/spending', {
        method: 'POST',
        body: { amountPence: Math.round(parseFloat(amount || '0') * 100), description: desc.trim() || 'Shopping', chain, date: todayIso() },
      });
      setData(res.budget);
      setAmount('');
      setDesc('');
    } catch (e: any) {
      setErrors(e.fields ?? { amountPence: e.message });
    } finally {
      setBusy(null);
    }
  };

  const remove = async (id: string) => {
    setBusy(id);
    try {
      setData(await api<Budget>(`/api/budget/spending/${id}`, { method: 'DELETE' }));
    } finally {
      setBusy(null);
    }
  };

  const over = data.remainingPence < 0;
  return (
    <Screen title="Budget" intro={`This week runs ${dayDate(data.weekStart)} to ${dayDate(data.weekEnd)}.`} refreshing={refreshing} onRefresh={refresh} offline={data.offline} back>
      <Card>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: space.md }}>
          <View>
            <T v="smallStrong" color={colors.inkSoft}>
              {over ? 'Over budget by' : 'Left this week'}
            </T>
            <T v="display" tabular color={over ? colors.beet : colors.ink}>
              {money(Math.abs(data.remainingPence))}
            </T>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <T v="small" color={colors.inkSoft}>
              Weekly budget
            </T>
            <T v="heading" tabular>
              {money(data.weeklyLimitPence)}
            </T>
          </View>
        </View>
        <View style={{ marginTop: space.md }}>
          <Meter value={data.spentPence} max={data.weeklyLimitPence} label="Spent this week" />
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: space.sm }}>
          <T v="small" color={colors.inkSoft} tabular>
            Spent {money(data.spentPence)}
          </T>
          {!editing ? <Button label="Change budget" kind="quiet" small onPress={() => { setLimit((data.weeklyLimitPence / 100).toString()); setEditing(true); }} /> : null}
        </View>
        {editing ? (
          <View style={{ marginTop: space.lg }}>
            <View style={{ marginBottom: space.md }}>
            <Segmented
              label="Budget period"
              options={[
                { key: 'week', label: 'Per week' },
                { key: 'month', label: 'Per month' },
              ]}
              value={period}
              onChange={setPeriod}
            />
            </View>
            <Field
              label={period === 'month' ? 'Monthly budget' : 'Weekly budget'}
              hint={period === 'month' && limit ? `That's ${money(weeklyPence(limit, 'month'))} a week.` : undefined}
              prefix="£"
              value={limit} onChangeText={(v) => setLimit(v.replace(/[^0-9.]/g, ''))} keyboardType="decimal-pad" inputMode="decimal" error={errors.limit} autoFocus onSubmitEditing={saveLimit} />
            <View style={{ flexDirection: 'row', gap: space.sm }}>
              <Button label="Save" small onPress={saveLimit} loading={busy === 'limit'} />
              <Button label="Cancel" kind="quiet" small onPress={() => setEditing(false)} />
            </View>
          </View>
        ) : null}
      </Card>

      <Section title="Add spending">
        <View style={{ flexDirection: 'row', gap: space.md }}>
          <View style={{ width: 130 }}>
            <Field label="Amount" prefix="£" value={amount} onChangeText={(v) => setAmount(v.replace(/[^0-9.]/g, ''))} keyboardType="decimal-pad" inputMode="decimal" placeholder="12.40" error={errors.amountPence} />
          </View>
          <View style={{ flex: 1 }}>
            <Field label="What for" value={desc} onChangeText={setDesc} placeholder="Top-up shop" error={errors.description} onSubmitEditing={addSpend} />
          </View>
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginBottom: space.lg }}>
          {CHAINS.map((c) => (
            <Chip key={c.key} label={c.name} selected={chain === c.key} onPress={() => setChain(chain === c.key ? null : c.key)} />
          ))}
        </View>
        <Button label="Add" onPress={addSpend} loading={busy === 'spend'} disabled={!amount} style={{ alignSelf: 'flex-start' }} />
      </Section>

      <Section title="This week">
        {data.entries.length === 0 ? (
          <Empty title="Nothing spent yet this week" body="Ticking items off your shopping list adds them here too." />
        ) : (
          <Card style={{ paddingVertical: 0, paddingHorizontal: 0 }}>
            {data.entries.map((e, idx) => (
              <View key={e.id} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md, paddingLeft: space.lg, paddingRight: space.sm, borderTopWidth: idx ? 1 : 0, borderTopColor: colors.sunk }}>
                <View style={{ flex: 1 }}>
                  <T v="bodyStrong">{e.description}</T>
                  <T v="small" color={colors.inkSoft}>
                    {[dayDate(e.date), e.chain ? chainName(e.chain) : null].filter(Boolean).join(', ')}
                  </T>
                </View>
                <T v="bodyStrong" tabular>
                  {money(e.amountPence)}
                </T>
                <Button label="Remove" kind="quiet" small onPress={() => remove(e.id)} loading={busy === e.id} accessibilityLabel={`Remove ${e.description}`} />
              </View>
            ))}
          </Card>
        )}
      </Section>

      <Section title="Last 8 weeks">
        <Card>
          <HistoryChart history={data.history} limit={data.weeklyLimitPence} />
        </Card>
      </Section>
    </Screen>
  );
}
