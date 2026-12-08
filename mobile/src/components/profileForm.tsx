import { Pressable, Platform, View } from 'react-native';
import { Chip, Field, Stepper, T } from './ui';
import { ALLERGENS, CHAINS, DIETS } from '@/lib/meta';
import { colors, radius, space } from '@/theme';

export type ProfileDraft = {
  budget: string;
  mealsPerDay: number;
  shoppingTripsPerWeek: number;
  cookOnceEatTwice: boolean;
  preferredChain: string | null;
  diet: string;
  allergies: string[];
  healthConsent: boolean;
};

export function draftFrom(p: any): ProfileDraft {
  return {
    budget: (p.weeklyBudgetPence / 100).toFixed(2).replace(/\.00$/, ''),
    mealsPerDay: p.mealsPerDay,
    shoppingTripsPerWeek: p.shoppingTripsPerWeek,
    cookOnceEatTwice: p.cookOnceEatTwice,
    preferredChain: p.preferredChain,
    diet: p.diet,
    allergies: p.allergies,
    healthConsent: p.healthConsent,
  };
}

export function draftToBody(d: ProfileDraft) {
  return {
    weeklyBudgetPence: Math.round(parseFloat(d.budget || '0') * 100),
    mealsPerDay: d.mealsPerDay,
    shoppingTripsPerWeek: d.shoppingTripsPerWeek,
    cookOnceEatTwice: d.cookOnceEatTwice,
    preferredChain: d.preferredChain,
    diet: d.diet,
    allergies: d.allergies,
    healthConsent: d.healthConsent,
  };
}

function Row({ label, help, children }: { label: string; help?: string; children: React.ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.lg, paddingVertical: space.md }}>
      <View style={{ flex: 1 }}>
        <T v="bodyStrong">{label}</T>
        {help ? (
          <T v="small" color={colors.inkSoft}>
            {help}
          </T>
        ) : null}
      </View>
      {children}
    </View>
  );
}

export function Toggle({ value, onChange, label }: { value: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <Pressable
      onPress={() => onChange(!value)}
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value }}
      style={({ focused }: any) => [
        { width: 52, height: 32, borderRadius: 16, padding: 3, backgroundColor: value ? colors.ink : colors.line, justifyContent: 'center' },
        null,
      ]}>
      <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: '#fff', alignSelf: value ? 'flex-end' : 'flex-start' }} />
    </Pressable>
  );
}

export function WeekFields({ d, set, errors = {} }: { d: ProfileDraft; set: (p: Partial<ProfileDraft>) => void; errors?: Record<string, string> }) {
  return (
    <View>
      <Field
        label="Weekly food budget"
        prefix="£"
        value={d.budget}
        onChangeText={(v) => set({ budget: v.replace(/[^0-9.]/g, '') })}
        keyboardType="decimal-pad"
        inputMode="decimal"
        hint="What you can spend on food each week, Monday to Sunday."
        error={errors.weeklyBudgetPence}
      />
      <Row label="Meals you cook a day" help={d.mealsPerDay === 1 ? 'Dinner' : d.mealsPerDay === 2 ? 'Lunch and dinner' : 'Breakfast, lunch and dinner'}>
        <Stepper value={d.mealsPerDay} onChange={(n) => set({ mealsPerDay: n })} min={1} max={3} label="meals a day" />
      </Row>
      <Row label="Cook once, eat twice" help="Tonight's dinner becomes tomorrow's lunch.">
        <Toggle value={d.cookOnceEatTwice} onChange={(v) => set({ cookOnceEatTwice: v })} label="Cook once, eat twice" />
      </Row>
      <Row label="Shopping trips a week">
        <Stepper value={d.shoppingTripsPerWeek} onChange={(n) => set({ shoppingTripsPerWeek: n })} min={1} max={7} label="shopping trips" />
      </Row>
      <T v="bodyStrong" style={{ marginTop: space.lg, marginBottom: space.sm }}>
        Where do you usually shop?
      </T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        <Chip label="Cheapest" selected={!d.preferredChain} onPress={() => set({ preferredChain: null })} />
        {CHAINS.map((c) => (
          <Chip key={c.key} label={c.name} selected={d.preferredChain === c.key} onPress={() => set({ preferredChain: c.key })} />
        ))}
      </View>
    </View>
  );
}

export function HealthFields({ d, set, error }: { d: ProfileDraft; set: (p: Partial<ProfileDraft>) => void; error?: string }) {
  const toggle = (k: string) => set({ allergies: d.allergies.includes(k) ? d.allergies.filter((a) => a !== k) : [...d.allergies, k] });
  return (
    <View>
      <T v="bodyStrong" style={{ marginBottom: space.sm }}>
        Diet
      </T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {DIETS.map((x) => (
          <Chip key={x.key} label={x.label} selected={d.diet === x.key} onPress={() => set({ diet: x.key })} />
        ))}
      </View>
      <T v="bodyStrong" style={{ marginTop: space.xl, marginBottom: space.xs }}>
        Allergies
      </T>
      <T v="small" color={colors.inkSoft} style={{ marginBottom: space.sm }}>
        The 14 allergens UK food labels must declare.
      </T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {ALLERGENS.map((a) => (
          <Chip key={a.key} label={a.label} selected={d.allergies.includes(a.key)} onPress={() => toggle(a.key)} />
        ))}
      </View>
      <Pressable
        onPress={() => set({ healthConsent: !d.healthConsent })}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: d.healthConsent }}
        style={{ flexDirection: 'row', gap: space.md, marginTop: space.xl, padding: space.lg, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1.5, borderColor: error ? colors.beet : colors.line }}>
        <View style={{ width: 22, height: 22, borderRadius: 5, borderWidth: 2, borderColor: colors.ink, backgroundColor: d.healthConsent ? colors.ink : 'transparent', alignItems: 'center', justifyContent: 'center', marginTop: 1 }}>
          {d.healthConsent ? (
            <T v="tiny" color="#fff">
              ✓
            </T>
          ) : null}
        </View>
        <View style={{ flex: 1 }}>
          <T v="smallStrong">Scran can store my diet and allergies</T>
          <T v="small" color={colors.inkSoft} style={{ marginTop: 2 }}>
            They count as health data. We keep them encrypted, apart from the rest of your account, use them only to filter recipes and never share them. You can delete them at any time.
          </T>
        </View>
      </Pressable>
      {error ? (
        <T v="small" color={colors.beet} style={{ marginTop: space.sm }}>
          {error}
        </T>
      ) : null}
    </View>
  );
}
