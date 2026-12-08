import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { Button, Chip, Notice, Screen, T } from '@/components/ui';
import { HealthFields, ProfileDraft, WeekFields, draftFrom, draftToBody } from '@/components/profileForm';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { colors, space } from '@/theme';

const STEPS = ['Your week', 'What you can eat', 'Your kitchen'];

// The things most student kitchens already have. Tapping is faster than typing, and the
// server fills in a typical use-by date for each so expiry alerts work from day one.
const STAPLES: { group: string; items: string[] }[] = [
  { group: 'Fridge', items: ['Milk', 'Eggs', 'Butter', 'Cheddar', 'Greek yogurt', 'Chicken breasts', 'Beef mince'] },
  { group: 'Fruit and veg', items: ['Onions', 'Garlic', 'Potatoes', 'Carrots', 'Peppers', 'Tomatoes', 'Spinach', 'Bananas', 'Lemons', 'Ginger'] },
  { group: 'Cupboard', items: ['Pasta', 'Rice', 'Chopped tomatoes', 'Baked beans', 'Chickpeas', 'Coconut milk', 'Tuna', 'Red lentils', 'Oats', 'Plain flour', 'Olive oil', 'Stock cubes', 'Soy sauce', 'Bread'] },
  { group: 'Freezer', items: ['Frozen peas'] },
];

export default function Onboarding() {
  const { user, setUser } = useAuth();
  const [step, setStep] = useState(0);
  const [d, setD] = useState<ProfileDraft>(() => draftFrom(user));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [have, setHave] = useState<string[]>([]);
  const toggle = (n: string) => setHave((h) => (h.includes(n) ? h.filter((x) => x !== n) : [...h, n]));
  const set = (p: Partial<ProfileDraft>) => setD((x) => ({ ...x, ...p }));

  const save = async (next: () => void) => {
    setBusy(true);
    setError(null);
    setErrors({});
    const body = draftToBody(d);
    if (d.healthConsent === false && (d.allergies.length || d.diet !== 'none')) {
      setErrors({ healthConsent: 'Tick the box so Scran can use these to filter recipes.' });
      setBusy(false);
      return;
    }
    try {
      const { profile } = await api('/api/profile', { method: 'PUT', body });
      setUser(profile);
      next();
    } catch (e: any) {
      setError(e.message);
      setErrors(e.fields ?? {});
    } finally {
      setBusy(false);
    }
  };

  const makePlan = async () => {
    setBusy(true);
    setError(null);
    try {
      if (have.length) await api('/api/inventory/batch', { method: 'POST', body: { items: have.map((name) => ({ name })) } });
      await api('/api/plan', { method: 'POST', body: {} });
      router.replace('/plan');
    } catch (e: any) {
      setError(e.message);
      setBusy(false);
    }
  };

  return (
    <Screen>
      <T v="small" color={colors.inkSoft} style={{ marginBottom: space.sm }}>
        Step {step + 1} of 3
      </T>
      <View style={{ flexDirection: 'row', gap: 6, marginBottom: space.xl }}>
        {STEPS.map((_, i) => (
          <View key={i} style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: i <= step ? colors.ink : colors.line }} />
        ))}
      </View>
      <T v="title" style={{ marginBottom: space.xs }}>
        {step === 0 ? `Hi ${user?.name}. What does your week look like?` : step === 1 ? 'Anything you can’t eat?' : 'What’s already in your kitchen?'}
      </T>
      <T v="body" color={colors.inkSoft} style={{ marginBottom: space.xl }}>
        {step === 0
          ? 'Scran plans around these. You can change them later.'
          : step === 1
            ? 'Recipes with these never reach your plan. If Scran can’t confirm what’s in an ingredient, it leaves the recipe out.'
            : 'Tap what you have. Scran plans around it and leaves it off your shopping list. Use-by dates are a guess for now, and you can fix them in the Pantry.'}
      </T>
      {error ? (
        <Notice tone="error" style={{ marginBottom: space.lg }}>
          {error}
        </Notice>
      ) : null}
      {step === 0 ? <WeekFields d={d} set={set} errors={errors} /> : null}
      {step === 1 ? <HealthFields d={d} set={set} error={errors.healthConsent} /> : null}
      {step === 2
        ? STAPLES.map((g) => (
            <View key={g.group} style={{ marginBottom: space.lg }}>
              <T v="bodyStrong" style={{ marginBottom: space.sm }}>
                {g.group}
              </T>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
                {g.items.map((n) => (
                  <Chip key={n} label={n} selected={have.includes(n)} onPress={() => toggle(n)} />
                ))}
              </View>
            </View>
          ))
        : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md, marginTop: space.xxl }}>
        {step === 0 ? <Button label="Continue" onPress={() => save(() => setStep(1))} loading={busy} /> : null}
        {step === 1 ? (
          <>
            <Button label="Continue" onPress={() => save(() => setStep(2))} loading={busy} />
            <Button label="Back" kind="quiet" onPress={() => setStep(0)} />
          </>
        ) : null}
        {step === 2 ? (
          <>
            <Button label={have.length ? `Add ${have.length} ${have.length === 1 ? 'thing' : 'things'} and plan my week` : 'Plan my week'} onPress={makePlan} loading={busy} />
            <Button label="Back" kind="quiet" onPress={() => setStep(1)} disabled={busy} />
          </>
        ) : null}
      </View>
    </Screen>
  );
}
