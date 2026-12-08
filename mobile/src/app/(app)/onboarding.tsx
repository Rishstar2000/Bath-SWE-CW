import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { Button, Notice, Screen, T } from '@/components/ui';
import { HealthFields, ProfileDraft, WeekFields, draftFrom, draftToBody } from '@/components/profileForm';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { colors, space } from '@/theme';

const STEPS = ['Your week', 'What you can eat', 'Your first plan'];

export default function Onboarding() {
  const { user, setUser } = useAuth();
  const [step, setStep] = useState(0);
  const [d, setD] = useState<ProfileDraft>(() => draftFrom(user));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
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
        {step === 0 ? `Hi ${user?.name}. What does your week look like?` : step === 1 ? 'Anything you can’t eat?' : 'Ready for your first week'}
      </T>
      <T v="body" color={colors.inkSoft} style={{ marginBottom: space.xl }}>
        {step === 0
          ? 'Scran plans around these. You can change them later.'
          : step === 1
            ? 'Recipes with these never reach your plan. If Scran can’t confirm what’s in an ingredient, it leaves the recipe out.'
            : 'Scran will pick seven dinners that fit your budget and use up what you already have. Add what’s in your fridge first and the plan gets cheaper.'}
      </T>
      {error ? (
        <Notice tone="error" style={{ marginBottom: space.lg }}>
          {error}
        </Notice>
      ) : null}
      {step === 0 ? <WeekFields d={d} set={set} errors={errors} /> : null}
      {step === 1 ? <HealthFields d={d} set={set} error={errors.healthConsent} /> : null}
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
            <Button label="Make my plan" onPress={makePlan} loading={busy} />
            <Button label="Add food I already have" kind="secondary" onPress={() => router.replace('/pantry')} disabled={busy} />
          </>
        ) : null}
      </View>
    </Screen>
  );
}
