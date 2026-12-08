import { useState } from 'react';
import { Pressable, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Button, Card, Empty, Loading, Notice, Screen, Section, Sticker, T } from '@/components/ui';
import { api } from '@/lib/api';
import { useApi } from '@/lib/useApi';
import { useAuth } from '@/lib/auth';
import { addDaysIso, dayName, money, shortDate, todayIso } from '@/lib/format';
import { allergenLabel } from '@/lib/meta';
import { colors, radius, space } from '@/theme';

type Meal = { slot: string; recipeId: string | null; name: string | null; thumb?: string; category?: string; area?: string; leftovers: boolean };
type Plan = {
  startDate: string;
  days: { date: string; meals: Meal[] }[];
  recipeIds: string[];
  estimatedCostPence: number;
  budgetPence: number;
  overBudget: boolean;
  usesPantry: { name: string; expiringSoon: boolean }[];
  safety: { checked: number; safe: number; excluded: number; reasons: { type: string; detail: string | null; recipes: number }[] };
  generationMs: number;
  stale?: boolean;
};

function reasonText(r: { type: string; detail: string | null; recipes: number }) {
  if (r.type === 'allergen') return `${r.recipes} contain ${allergenLabel(r.detail!).toLowerCase()}`;
  if (r.type === 'diet') return `${r.recipes} contain ${r.detail}`;
  return `${r.recipes} have an ingredient Scran couldn't check`;
}

export default function PlanScreen() {
  const { user } = useAuth();
  const { data, setData, error, loading, refreshing, refresh } = useApi<{ plan: Plan | null }>('/api/plan');
  const [busy, setBusy] = useState(false);
  const [swapping, setSwapping] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const { width } = useWindowDimensions();
  const wide = width >= 900;

  const generate = async () => {
    setBusy(true);
    setActionError(null);
    try {
      const res = await api<{ plan: Plan }>('/api/plan', { method: 'POST', body: {} });
      setData({ plan: res.plan });
    } catch (e: any) {
      setActionError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const swap = async (recipeId: string) => {
    setSwapping(recipeId);
    setActionError(null);
    try {
      const res = await api<{ plan: Plan }>('/api/plan/swap', { method: 'POST', body: { recipeId } });
      setData({ plan: res.plan });
    } catch (e: any) {
      setActionError(e.message);
    } finally {
      setSwapping(null);
    }
  };

  if (loading) return <Screen title="This week"><Loading /></Screen>;
  const plan = data?.plan && !data.plan.stale ? data.plan : null;
  const today = todayIso();

  if (!plan) {
    return (
      <Screen title="This week" offline={data?.offline}>
        {error ? <Notice tone="error">{error}</Notice> : null}
        {actionError ? <Notice tone="error" style={{ marginBottom: space.lg }}>{actionError}</Notice> : null}
        <Empty
          title={data?.plan?.stale ? 'Last week’s plan has finished' : 'No plan yet'}
          body={`Scran picks ${user?.mealsPerDay === 1 ? 'seven dinners' : 'a week of meals'} that fit your budget, uses what's already in your fridge first and leaves out anything you can't eat. It takes a few seconds.`}
          action={<Button label={busy ? 'Planning your week…' : 'Plan my week'} onPress={generate} loading={busy} />}
        />
      </Screen>
    );
  }

  const end = addDaysIso(plan.startDate, 6);
  const allergyReasons = plan.safety.reasons.filter((r) => r.type !== 'unverified');
  const unverified = plan.safety.reasons.find((r) => r.type === 'unverified');
  const restricted = (user?.allergies.length ?? 0) > 0 || (user?.diet ?? 'none') !== 'none';

  return (
    <Screen
      title="This week"
      intro={
        <T v="body" color={colors.inkSoft} style={{ marginTop: space.xs }} tabular>
          {shortDate(plan.startDate)} to {shortDate(end)}. About {money(plan.estimatedCostPence)} to shop for
          {plan.overBudget ? `, more than the ${money(plan.budgetPence)} you have left.` : `, within the ${money(plan.budgetPence)} you have left.`}
        </T>
      }
      refreshing={refreshing}
      onRefresh={refresh}
      offline={data?.offline}
      wide
      right={wide ? <Button label="New plan" kind="secondary" small onPress={generate} loading={busy} /> : null}>
      {actionError ? <Notice tone="error" style={{ marginBottom: space.lg }}>{actionError}</Notice> : null}
      {plan.overBudget ? (
        <Notice tone="warn" style={{ marginBottom: space.lg }}>
          Even the cheapest safe recipes come to more than you have left this week. Add food you already have to the pantry, or raise your budget.
        </Notice>
      ) : null}

      <View style={{ flexDirection: wide ? 'row-reverse' : 'column', gap: space.xl, alignItems: 'flex-start' }}>
        <View style={{ width: wide ? 300 : '100%', gap: space.md }}>
          {restricted ? (
            <Card>
              <T v="bodyStrong">
                {plan.safety.safe} of {plan.safety.checked} recipes are safe for you
              </T>
              <View style={{ marginTop: space.sm, gap: 4 }}>
                {allergyReasons.map((r) => (
                  <T key={`${r.type}${r.detail}`} v="small" color={colors.inkSoft}>
                    {reasonText(r)}
                  </T>
                ))}
                {unverified ? (
                  <T v="small" color={colors.inkSoft}>
                    {reasonText(unverified)}, so they were left out too
                  </T>
                ) : null}
              </View>
              <T v="tiny" color={colors.inkSoft} style={{ marginTop: space.md }}>
                Always check the label on the pack. Recipes and products change.
              </T>
            </Card>
          ) : null}
          {plan.usesPantry.length ? (
            <Card>
              <T v="bodyStrong">Uses what you have</T>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: space.sm }}>
                {plan.usesPantry.map((p) =>
                  p.expiringSoon ? (
                    <Sticker key={p.name} small>
                      {p.name}
                    </Sticker>
                  ) : (
                    <View key={p.name} style={{ backgroundColor: colors.sunk, borderRadius: 3, paddingHorizontal: 6, paddingVertical: 1 }}>
                      <T v="tiny">{p.name}</T>
                    </View>
                  ),
                )}
              </View>
              {plan.usesPantry.some((p) => p.expiringSoon) ? (
                <T v="tiny" color={colors.inkSoft} style={{ marginTop: space.sm }}>
                  Yellow means it goes off within three days, so it's early in the week.
                </T>
              ) : null}
            </Card>
          ) : null}
          <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
            <Button label="Shopping list" onPress={() => router.push('/list')} />
            {!wide ? <Button label="New plan" kind="secondary" onPress={generate} loading={busy} /> : null}
          </View>
        </View>

        <View style={{ flex: wide ? 1 : undefined, width: wide ? undefined : '100%' }}>
          {plan.days.map((d) => {
            const isToday = d.date === today;
            const past = d.date < today;
            return (
              <View key={d.date} style={{ marginBottom: space.xl, opacity: past ? 0.55 : 1 }}>
                <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: space.sm, marginBottom: space.sm }}>
                  <T v="heading">{isToday ? 'Today' : dayName(d.date, true)}</T>
                  <T v="small" color={colors.inkSoft}>
                    {shortDate(d.date)}
                  </T>
                </View>
                <View style={{ gap: space.sm }}>
                  {d.meals.map((m) =>
                    m.recipeId ? (
                      <View key={m.slot} style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: isToday ? colors.ink : colors.line }}>
                        <Pressable
                          onPress={() => router.push(`/recipe/${m.recipeId}`)}
                          accessibilityRole="link"
                          accessibilityLabel={`${m.slot}: ${m.name}`}
                          style={({ hovered }: any) => [{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.sm, borderRadius: radius.lg }, hovered && { backgroundColor: colors.ground }]}>
                          {m.thumb ? (
                            <Image source={`${m.thumb}/small`} style={{ width: 56, height: 56, borderRadius: radius.md, opacity: m.leftovers ? 0.6 : 1 }} contentFit="cover" />
                          ) : null}
                          <View style={{ flex: 1 }}>
                            <T v="small" color={colors.inkSoft}>
                              {m.slot}
                              {m.leftovers ? ', leftovers' : ''}
                            </T>
                            <T v="bodyStrong" numberOfLines={2}>
                              {m.name}
                            </T>
                          </View>
                        </Pressable>
                        {!m.leftovers && !past ? (
                          <Button label="Swap" kind="quiet" small onPress={() => swap(m.recipeId!)} loading={swapping === m.recipeId} disabled={swapping !== null} accessibilityLabel={`Swap ${m.name}`} style={{ marginRight: space.sm }} />
                        ) : null}
                      </View>
                    ) : (
                      <View key={m.slot} style={{ padding: space.md, borderRadius: radius.lg, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.line }}>
                        <T v="small" color={colors.inkSoft}>
                          {m.slot}: free. Eat from the pantry.
                        </T>
                      </View>
                    ),
                  )}
                </View>
              </View>
            );
          })}
          <T v="tiny" color={colors.inkSoft}>
            Planned in {(plan.generationMs / 1000).toFixed(1)} s from recipes on TheMealDB.
          </T>
        </View>
      </View>
    </Screen>
  );
}
