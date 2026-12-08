import { Linking, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { useLocalSearchParams } from 'expo-router';
import { Button, Card, LinkText, Loading, Notice, Screen, Section, T } from '@/components/ui';
import { useCooking } from '@/components/meal';
import { dayName, todayIso } from '@/lib/format';
import { useApi } from '@/lib/useApi';
import { allergenLabel } from '@/lib/meta';
import { colors, radius, space } from '@/theme';

type Recipe = {
  id: string;
  name: string;
  category: string;
  area: string;
  thumb: string;
  instructions: string;
  source: string;
  allergens: string[];
  unverifiedIngredients: number;
  ingredients: { name: string; measure: string; allergens: string[]; verified: boolean; flagged: boolean }[];
};

export default function RecipeScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, error, loading } = useApi<{ recipe: Recipe }>(`/api/recipes/${id}`);
  const plan = useApi<{ plan: any }>('/api/plan');
  const cooking = useCooking((p) => plan.setData({ plan: p }));
  const { width } = useWindowDimensions();
  const wide = width >= 900;
  if (loading) return <Screen back><Loading /></Screen>;
  if (!data) return <Screen back title="Recipe"><Notice tone="error">{error ?? 'Recipe not found'}</Notice></Screen>;
  const r = data.recipe;
  const flagged = r.ingredients.filter((i) => i.flagged);
  const steps = r.instructions
    .split(/\r?\n+/)
    .map((s) => s.replace(/^(step\s*)?\d+[.):]?\s*/i, '').trim())
    .filter((s) => s.length > 2);
  const mealDbId = r.id.replace('mealdb-', '');
  // Where this recipe sits in this week's plan, if it does.
  const today = todayIso();
  const slot = (plan.data?.plan?.days ?? [])
    .flatMap((d: any) => d.meals.map((m: any) => ({ ...m, date: d.date })))
    .find((m: any) => m.recipeId === r.id && !m.leftovers);

  return (
    <Screen back wide>
      <View style={{ flexDirection: wide ? 'row' : 'column', gap: space.xl }}>
        <View style={{ width: wide ? 340 : '100%' }}>
          {r.thumb ? <Image source={r.thumb} style={{ width: '100%', aspectRatio: 1, borderRadius: radius.lg, backgroundColor: colors.sunk }} contentFit="cover" accessibilityLabel={r.name} /> : null}
        </View>
        <View style={{ flex: 1 }}>
          <T v="title">{r.name}</T>
          <T v="body" color={colors.inkSoft} style={{ marginTop: space.xs }}>
            {[r.area, r.category].filter(Boolean).join(' ').trim() || 'Recipe'}
          </T>
          {slot ? (
            <View style={{ marginTop: space.lg, gap: space.sm }}>
              <T v="small" color={colors.inkSoft}>
                In your plan: {slot.date === today ? 'today' : dayName(slot.date, true)}, {slot.slot.toLowerCase()}.
              </T>
              {cooking.banner}
              {slot.cooked ? (
                <T v="smallStrong">✓ Cooked</T>
              ) : slot.date <= today ? (
                <View style={{ alignItems: 'flex-start' }}>
                  <Button label="I cooked this" kind="secondary" onPress={() => cooking.cook(r.id)} loading={cooking.busy === r.id} />
                </View>
              ) : null}
            </View>
          ) : null}
          {flagged.length ? (
            <Notice tone="error" style={{ marginTop: space.lg }}>
              {`Contains ${flagged.map((f) => f.name).join(', ')}, which ${flagged.length === 1 ? 'has' : 'have'} something on your allergy list. Scran keeps this out of your plan.`}
            </Notice>
          ) : null}
          <View style={{ marginTop: space.lg }}>
            <T v="smallStrong">{r.allergens.length ? `Contains ${r.allergens.map((a) => allergenLabel(a).toLowerCase()).join(', ')}` : 'None of the 14 major allergens found'}</T>
            {r.unverifiedIngredients ? (
              <T v="small" color={colors.inkSoft}>
                {r.unverifiedIngredients} ingredient{r.unverifiedIngredients === 1 ? '' : 's'} could not be checked.
              </T>
            ) : null}
          </View>
          <Section title="Ingredients" style={{ marginTop: space.xl }}>
            <Card style={{ paddingVertical: space.xs }}>
              {r.ingredients.map((i, idx) => (
                <View key={`${i.name}${idx}`} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.md, paddingVertical: 10, borderTopWidth: idx ? 1 : 0, borderTopColor: colors.sunk }}>
                  <View style={{ flex: 1 }}>
                    <T v="body" color={i.flagged ? colors.beet : colors.ink}>
                      {i.name}
                    </T>
                    {i.allergens.length || !i.verified ? (
                      <T v="tiny" color={i.flagged ? colors.beet : colors.inkSoft}>
                        {i.verified ? i.allergens.map(allergenLabel).join(', ') : 'Not checked'}
                      </T>
                    ) : null}
                  </View>
                  <T v="small" color={colors.inkSoft} style={{ textAlign: 'right', maxWidth: '45%' }}>
                    {i.measure}
                  </T>
                </View>
              ))}
            </Card>
          </Section>
          <Section title="Method">
            <View style={{ gap: space.md }}>
              {steps.map((s, i) => (
                <View key={i} style={{ flexDirection: 'row', gap: space.md }}>
                  <T v="bodyStrong" color={colors.inkSoft} tabular style={{ width: 22 }}>
                    {i + 1}
                  </T>
                  <T v="body" style={{ flex: 1 }}>
                    {s}
                  </T>
                </View>
              ))}
            </View>
          </Section>
          <View style={{ marginTop: space.xl, flexDirection: 'row', gap: 4, flexWrap: 'wrap', alignItems: 'center' }}>
            <T v="small" color={colors.inkSoft}>
              Recipe from
            </T>
            <LinkText label="TheMealDB" onPress={() => Linking.openURL(`https://www.themealdb.com/meal/${mealDbId}`)} />
          </View>
        </View>
      </View>
    </Screen>
  );
}
