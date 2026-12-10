// Shared households: flatmates join with a code, then see each other's shared pantry items and
// this week's purchases on the list, so the flat doesn't buy two bags of onions.
import { useState } from 'react';
import { View } from 'react-native';
import { Button, Card, Field, Notice, T } from '@/components/ui';
import { api } from '@/lib/api';
import { useApi } from '@/lib/useApi';
import { colors, space } from '@/theme';

type Household = { id: string; name: string; code: string; members: { id: string; name: string; you: boolean }[] };

export function HouseholdCard() {
  const { data, reload } = useApi<{ household: Household | null }>('/api/household');
  const [mode, setMode] = useState<'none' | 'create' | 'join'>('none');
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const h = data?.household;

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      setMode('none');
      setValue('');
      await reload();
    } catch (e: any) {
      setError(e.fields?.name ?? e.fields?.code ?? e.message);
    } finally {
      setBusy(false);
    }
  };

  if (h) {
    const others = h.members.filter((m) => !m.you).map((m) => m.name);
    return (
      <Card>
        <T v="bodyStrong">{h.name}</T>
        <T v="small" color={colors.inkSoft} style={{ marginTop: 2 }}>
          {others.length ? `You and ${others.join(', ')}.` : 'Just you so far.'} Flatmates join with the code{' '}
          <T v="smallStrong" color={colors.ink} selectable>
            {h.code}
          </T>
          .
        </T>
        <T v="small" color={colors.inkSoft} style={{ marginTop: space.sm }}>
          Pantry items you mark as shared count as &quot;already have&quot; on their lists, and the list warns you when a flatmate has already bought something this week. Plans and budgets stay your own.
        </T>
        {error ? <Notice tone="error" style={{ marginTop: space.md }}>{error}</Notice> : null}
        <Button label="Leave household" kind="quiet" small onPress={() => run(() => api('/api/household', { method: 'DELETE' }))} loading={busy} style={{ marginTop: space.md, alignSelf: 'flex-start' }} />
      </Card>
    );
  }

  return (
    <Card>
      <T v="small" color={colors.inkSoft}>
        Live with others? Share staples like oil and rice, and see what your flatmates have already bought this week.
      </T>
      {mode === 'none' ? (
        <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.md }}>
          <Button label="Start a household" kind="secondary" small onPress={() => setMode('create')} />
          <Button label="Join with a code" kind="quiet" small onPress={() => setMode('join')} />
        </View>
      ) : (
        <View style={{ marginTop: space.md }}>
          <Field
            label={mode === 'create' ? 'Household name' : 'Code from your flatmate'}
            value={value}
            onChangeText={setValue}
            autoCapitalize={mode === 'join' ? 'characters' : 'words'}
            placeholder={mode === 'create' ? 'Flat 4, Norwood House' : 'K7P2QX'}
            error={error ?? undefined}
          />
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            <Button
              label={mode === 'create' ? 'Create' : 'Join'}
              small
              loading={busy}
              onPress={() => run(() => (mode === 'create' ? api('/api/household', { method: 'POST', body: { name: value } }) : api('/api/household/join', { method: 'POST', body: { code: value } })))}
            />
            <Button label="Cancel" kind="quiet" small onPress={() => { setMode('none'); setError(null); }} />
          </View>
        </View>
      )}
    </Card>
  );
}
