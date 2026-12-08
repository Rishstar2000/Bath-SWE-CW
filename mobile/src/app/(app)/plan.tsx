import { useEffect, useState } from 'react';
import { Pressable, View, useWindowDimensions } from 'react-native';
import { router } from 'expo-router';
import { Meal, MealRow, useCooking } from '@/components/meal';
import { Button, Card, Empty, Loading, Notice, Screen, Section, Sticker, T } from '@/components/ui';
import { api } from '@/lib/api';
import { useApi } from '@/lib/useApi';
import { useAuth } from '@/lib/auth';
import { addDaysIso, dayName, money, shortDate, todayIso } from '@/lib/format';
import { allergenLabel } from '@/lib/meta';
import { colors, radius, space } from '@/theme';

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
  const nutrition = useApi<{ plannedAvg: { kcal: number; protein: number; fibre: number } | null; targets: { kcal: number; protein: number; fibre: number } }>('/api/nutrition');
  const reloadNutrition = nutrition.reload;
  useEffect(() => {
    if (data?.plan) reloadNutrition();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data?.plan]);
  const [busy, setBusy] = useState(false);
  const [swapping, setSwapping] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [showSafety, setShowSafety] = useState(false);
  const { width } = useWindowDimensions();
  const wide = width >= 900;
  const cooking = useCooking((plan) => setData({ plan }));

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

  const safetyCard = (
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
        Always check the label on the pack. Recipes and products change. This is guidance, not medical advice.
      </T>
    </Card>
  );

  const pantryCard = plan.usesPantry.length ? (
    <Card style={{ width: '100%' }}>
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
  ) : null;

  const avg = nutrition.data?.plannedAvg;
  const nutritionCard = avg ? (
    <Card style={{ width: '100%' }} onPress={() => router.push('/nutrition')} accessibilityLabel="Open nutrition">
      <T v="bodyStrong">Each day, from these meals</T>
      <T v="small" color={colors.inkSoft} tabular style={{ marginTop: 2 }}>
        {`About ${avg.kcal} kcal, ${avg.protein} g protein and ${avg.fibre} g fibre a day, against targets of ${nutrition.data!.targets.kcal} kcal, ${nutrition.data!.targets.protein} g and ${nutrition.data!.targets.fibre} g. Lunch and dinner only, estimated.`}
      </T>
    </Card>
  ) : null;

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

      {cooking.banner}

      {!wide ? (
        // Phone: the meals are the point, so lead with them. Safety detail is one tap away.
        <View style={{ gap: space.md, marginBottom: space.xl }}>
          <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
            <Button label="Shopping list" onPress={() => router.push('/list')} />
            <Button label="New plan" kind="secondary" onPress={generate} loading={busy} />
          </View>
          {restricted ? (
            <Pressable onPress={() => setShowSafety((x) => !x)} accessibilityRole="button" accessibilityState={{ expanded: showSafety }}>
              <T v="small" color={colors.inkSoft}>
                {plan.safety.safe} of {plan.safety.checked} recipes are safe for you.{' '}
                <T v="smallStrong" color={colors.beet}>
                  {showSafety ? 'Hide why' : 'Why?'}
                </T>
              </T>
            </Pressable>
          ) : null}
          {restricted && showSafety ? safetyCard : null}
        </View>
      ) : null}

      <View style={{ flexDirection: wide ? 'row-reverse' : 'column', gap: space.xl, alignItems: 'flex-start' }}>
        {wide ? (
          <View style={{ width: 300, gap: space.md }}>
            {restricted ? safetyCard : null}
            {pantryCard}
            {nutritionCard}
            <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
              <Button label="Shopping list" onPress={() => router.push('/list')} />
            </View>
          </View>
        ) : null}

        <View style={{ flex: wide ? 1 : undefined, width: wide ? undefined : '100%' }}>
          {plan.days.map((d) => {
            const isToday = d.date === today;
            const past = d.date < today;
            return (
              <View key={d.date} style={{ marginBottom: space.xl }}>
                <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: space.sm, marginBottom: space.sm }}>
                  <T v="heading" color={past ? colors.inkSoft : colors.ink}>
                    {isToday ? 'Today' : dayName(d.date, true)}
                  </T>
                  <T v="small" color={colors.inkSoft}>
                    {shortDate(d.date)}
                  </T>
                </View>
                <View style={{ gap: space.sm }}>
                  {d.meals.map((m) => (
                    <MealRow
                      key={m.slot}
                      meal={m}
                      highlight={isToday}
                      canCook={d.date <= today}
                      canSwap={d.date >= today}
                      cooking={cooking.busy === m.recipeId}
                      swapping={swapping === m.recipeId}
                      onCook={() => cooking.cook(m.recipeId!)}
                      onSwap={() => swap(m.recipeId!)}
                    />
                  ))}
                </View>
              </View>
            );
          })}
          {!wide ? pantryCard : null}
          {!wide && nutritionCard ? <View style={{ marginTop: space.md }}>{nutritionCard}</View> : null}
          <T v="tiny" color={colors.inkSoft} style={{ marginTop: space.md }}>
            Planned in {(plan.generationMs / 1000).toFixed(1)} s from recipes on TheMealDB.
          </T>
        </View>
      </View>
    </Screen>
  );
}
