// One planned meal, as shown on Today and Plan. The week's loop ends here: "Cooked it" takes the
// fresh ingredients out of the pantry, so next week's plan doesn't count food that's been eaten.
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Button, Notice, T } from '@/components/ui';
import { api } from '@/lib/api';
import { colors, radius, space } from '@/theme';

export type Meal = {
  slot: string;
  recipeId: string | null;
  name: string | null;
  thumb?: string;
  category?: string;
  area?: string;
  leftovers: boolean;
  cooked?: boolean;
};

type CookResult = { plan: any; usedUp?: string[]; kept?: string[]; restored?: string[] };

function listText(names: string[]) {
  if (names.length <= 1) return names.join('');
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

// Cooking state for a screen: which meal is busy, and the message (with undo) to show after.
export function useCooking(onPlan: (plan: any) => void) {
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<{ recipeId: string; text: string; undo: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async (recipeId: string, undo = false) => {
    setBusy(recipeId);
    setError(null);
    try {
      const r = await api<CookResult>('/api/plan/cooked', { method: 'POST', body: { recipeId, undo } });
      onPlan(r.plan);
      if (undo) {
        setNote(r.restored?.length ? { recipeId, text: `Put ${listText(r.restored)} back in your pantry.`, undo: false } : null);
      } else {
        const used = r.usedUp ?? [];
        setNote({
          recipeId,
          text: used.length ? `Nice. Took ${listText(used)} out of your pantry.` : 'Nice. Nothing fresh to take out of your pantry.',
          undo: true,
        });
      }
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  };

  const banner = error ? (
    <Notice tone="error" style={{ marginBottom: space.lg }}>
      {error}
    </Notice>
  ) : note ? (
    <Notice style={{ marginBottom: space.lg }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md }}>
        <T v="small" style={{ flex: 1 }}>
          {note.text}
        </T>
        {note.undo ? <Button label="Undo" kind="quiet" small onPress={() => run(note.recipeId, true)} loading={busy === note.recipeId} /> : null}
      </View>
    </Notice>
  ) : null;

  return { busy, cook: (id: string) => run(id), banner };
}

export function MealRow({
  meal: m,
  highlight,
  canCook,
  canSwap,
  cooking,
  swapping,
  onCook,
  onSwap,
}: {
  meal: Meal;
  highlight?: boolean;
  canCook?: boolean;
  canSwap?: boolean;
  cooking?: boolean;
  swapping?: boolean;
  onCook?: () => void;
  onSwap?: () => void;
}) {
  if (!m.recipeId) {
    return (
      <View style={{ padding: space.md, borderRadius: radius.lg, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.line }}>
        <T v="small" color={colors.inkSoft}>
          {m.slot}: nothing to cook. Eat from the pantry.
        </T>
      </View>
    );
  }
  const done = Boolean(m.cooked);
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: colors.surface,
        borderRadius: radius.lg,
        borderWidth: 1,
        borderColor: highlight && !done ? colors.ink : colors.line,
        overflow: 'hidden',
      }}>
      <Pressable
        onPress={() => router.push(`/recipe/${m.recipeId}`)}
        accessibilityRole="link"
        accessibilityLabel={`${m.slot}${m.leftovers ? ', leftovers' : ''}: ${m.name}${done ? ', cooked' : ''}`}
        style={({ hovered }: any) => [{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.sm }, hovered && { backgroundColor: colors.ground }]}>
        {m.thumb ? (
          <Image source={`${m.thumb}/small`} style={{ width: 56, height: 56, borderRadius: radius.md, opacity: m.leftovers || done ? 0.55 : 1 }} contentFit="cover" />
        ) : null}
        <View style={{ flex: 1 }}>
          <T v="small" color={colors.inkSoft}>
            {m.slot}
            {m.leftovers ? ', leftovers' : ''}
            {done ? ', cooked' : ''}
          </T>
          <T v="bodyStrong" numberOfLines={2} color={done ? colors.inkSoft : colors.ink}>
            {m.name}
          </T>
        </View>
      </Pressable>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2, paddingRight: space.sm }}>
        {canCook && !m.leftovers && !done ? (
          <Button label="Cooked it" kind="secondary" small onPress={onCook} loading={cooking} accessibilityLabel={`I cooked ${m.name}`} />
        ) : null}
        {done && !m.leftovers ? (
          <T v="smallStrong" color={colors.inkSoft} style={{ paddingHorizontal: space.sm }}>
            ✓ Cooked
          </T>
        ) : null}
        {canSwap && !m.leftovers && !done ? (
          <Button label="Swap" kind="quiet" small onPress={onSwap} loading={swapping} accessibilityLabel={`Swap ${m.name}`} />
        ) : null}
      </View>
    </View>
  );
}
