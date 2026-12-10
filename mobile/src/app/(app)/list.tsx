import { useMemo, useState } from 'react';
import { Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { router } from 'expo-router';
import { Button, Card, Empty, Loading, Meter, Notice, Screen, Section, Sticker, T } from '@/components/ui';
import { api } from '@/lib/api';
import { useApi } from '@/lib/useApi';
import { money, shortDate } from '@/lib/format';
import { allergenLabel } from '@/lib/meta';
import { colors, radius, space } from '@/theme';
import { ShopMix } from '@/components/shopMix';

type Price = { chain: string; chainName: string; pence: number; regularPence: number; discountPct: number | null; source: string; sourceType: string; asOf: string; isEstimate: boolean; product?: string; pack?: string | null; inStock?: boolean | null };
type Item = { key: string; name: string; pack: string | null; category: string; recipes: string[]; measures: string[]; have: boolean; inventoryName: string | null; bought: boolean; price: Price | null; cheapest: { chain: string; chainName: string; pence: number } | null; flatmateBought?: string; sharedBy?: string };
type List = {
  items: Item[];
  excluded: { name: string; recipe: string; allergens: string[] }[];
  totals: { chain: string; chainName: string; pence: number; deals: number; live?: number; items?: number }[];
  chain: string;
  chainName: string;
  totalPence: number;
  remainingToBuyPence: number;
  budgetPence: number;
  overBudget: boolean;
  overByPence: number;
  savingVsDearestPence: number;
  estimatedItems: number;
};

const CATEGORY: Record<string, string> = {
  produce: 'Fruit and veg',
  herbs: 'Fruit and veg',
  meat: 'Meat',
  fish: 'Fish',
  dairy: 'Fridge',
  eggs: 'Fridge',
  bakery: 'Bakery',
  frozen: 'Frozen',
  tins: 'Tins and jars',
  cupboard: 'Cupboard',
  spices: 'Herbs and spices',
  drinks: 'Drinks',
  other: 'Other',
};

// Shop-walk order.
const AISLE = ['Fruit and veg', 'Bakery', 'Meat', 'Fish', 'Fridge', 'Frozen', 'Tins and jars', 'Cupboard', 'Herbs and spices', 'Drinks', 'Other'];

const focusRing = {} // focus ring comes from global.css :focus-visible;

export default function ListScreen() {
  const [chain, setChain] = useState<string | null>(null);
  const { data, setData, error, loading, refreshing, refresh } = useApi<{ list: List | null }>(chain ? `/api/shopping-list?chain=${chain}` : '/api/shopping-list');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [showHave, setShowHave] = useState(false);
  const { width } = useWindowDimensions();
  const wide = width >= 900;

  const list = data?.list ?? null;
  const toBuy = useMemo(() => (list ? list.items.filter((i) => !i.have) : []), [list]);
  const have = useMemo(() => (list ? list.items.filter((i) => i.have) : []), [list]);
  const groups = useMemo(() => {
    const m = new Map<string, Item[]>();
    for (const i of toBuy) {
      const g = CATEGORY[i.category] ?? 'Other';
      m.set(g, [...(m.get(g) ?? []), i]);
    }
    return [...m].sort((a, b) => AISLE.indexOf(a[0]) - AISLE.indexOf(b[0]));
  }, [toBuy]);

  if (loading && !data) return <Screen title="Shopping list"><Loading /></Screen>;
  if (!list) {
    return (
      <Screen title="Shopping list" offline={data?.offline}>
        {error ? <Notice tone="error">{error}</Notice> : null}
        <Empty title="Plan your week first" body="Your list is built from this week's meals, minus what's already in your pantry." action={<Button label="Go to plan" onPress={() => router.push('/plan')} />} />
      </Screen>
    );
  }

  const pickedItems = toBuy.filter((i) => picked.has(i.key));
  const pickedTotal = pickedItems.reduce((s, i) => s + (i.price?.pence ?? 0), 0);
  const left = toBuy.filter((i) => !i.bought).length;
  const asOf = toBuy.find((i) => i.price && i.price.sourceType !== 'live')?.price?.asOf;
  const liveCount = toBuy.filter((i) => i.price?.sourceType === 'live').length;

  const toggle = (k: string) =>
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(k)) n.delete(k);
      else n.add(k);
      return n;
    });

  const markBought = async () => {
    setBusy(true);
    setActionError(null);
    try {
      const res = await api<{ list: List }>('/api/shopping-list/bought', { method: 'POST', body: { itemKeys: [...picked], chain: list.chain } });
      setData({ list: res.list });
      setDone(`Added ${money(pickedTotal)} to this week's spending and ${pickedItems.length} item${pickedItems.length === 1 ? '' : 's'} to your pantry.`);
      setPicked(new Set());
    } catch (e: any) {
      setActionError(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ flex: 1 }}>
      <Screen
        title="Shopping list"
        intro={
          <T v="body" color={colors.inkSoft} style={{ marginTop: space.xs }} tabular>
            {left === 0 ? `All bought. You spent about ${money(list.totalPence)} at ${list.chainName}.` : `${left} thing${left === 1 ? '' : 's'} to buy at ${list.chainName}, about ${money(list.remainingToBuyPence)}.`}
          </T>
        }
        refreshing={refreshing}
        onRefresh={refresh}
        offline={data?.offline}
        wide>
        {done ? <Notice style={{ marginBottom: space.lg }}>{done}</Notice> : null}
        {actionError ? <Notice tone="error" style={{ marginBottom: space.lg }}>{actionError}</Notice> : null}

        <T v="smallStrong" style={{ marginBottom: space.sm }}>
          Price at each shop
        </T>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm, paddingBottom: 4 }} style={{ marginHorizontal: -2 }}>
          {list.totals.map((t, idx) => {
            const on = t.chain === list.chain;
            return (
              <Pressable
                key={t.chain}
                onPress={() => {
                  setChain(t.chain);
                  setPicked(new Set());
                  setDone(null);
                }}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                accessibilityLabel={`${t.chainName}, ${money(t.pence)}${t.live ? `, ${t.live} of ${t.items} prices from the shop's website` : ', estimated'}`}
                style={({ hovered, focused }: any) => [
                  { minWidth: 104, paddingVertical: space.md, paddingHorizontal: space.md, borderRadius: radius.md, borderWidth: 1.5, backgroundColor: colors.surface, borderColor: on ? colors.ink : hovered ? colors.inkFaint : colors.line, margin: 2 },
                  focused && focusRing,
                ]}>
                <T v="small" color={on ? colors.ink : colors.inkSoft}>
                  {t.chainName}
                </T>
                <T v="heading" tabular>
                  {money(t.pence)}
                </T>
                <T v="tiny" color={colors.inkSoft}>
                  {idx === 0 ? 'Cheapest' : `+${money(t.pence - list.totals[0].pence)}`}
                </T>
                <T v="tiny" color={colors.inkSoft}>
                  {t.live ? `${t.live} of ${t.items} shop prices` : 'estimated'}
                </T>
              </Pressable>
            );
          })}
        </ScrollView>
        {list.totals.some((t) => t.live) && list.totals.some((t) => !t.live) ? (
          <T v="tiny" color={colors.inkSoft} style={{ marginTop: space.sm }}>
            Totals marked &quot;estimated&quot; use Scran&apos;s sample prices, so they can be off in either direction. Compare them with care.
          </T>
        ) : null}

        <View style={{ marginTop: space.xl }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: space.sm }}>
            <T v="smallStrong">List total against your budget</T>
            <T v="smallStrong" tabular color={list.overBudget ? colors.beet : colors.ink}>
              {money(list.totalPence)} of {money(list.budgetPence)}
            </T>
          </View>
          <Meter value={list.totalPence} max={Math.max(list.budgetPence, 1)} label="List total against budget" />
          {list.overBudget ? (
            <Notice tone="error" style={{ marginTop: space.md }}>
              {`This list is ${money(list.overByPence)} over what you have left this week. Swap a meal on the plan, try a cheaper shop or tick off what you already have.`}
            </Notice>
          ) : list.savingVsDearestPence > 0 ? (
            <T v="small" color={colors.inkSoft} style={{ marginTop: space.sm }} tabular>
              {money(list.savingVsDearestPence)} less than the same list at {list.totals[list.totals.length - 1].chainName}.
            </T>
          ) : null}
        </View>

        {left > 0 ? <ShopMix /> : null}

        {list.excluded.length ? (
          <Notice tone="warn" style={{ marginTop: space.lg }}>
            {`Left off: ${list.excluded.map((e) => `${e.name} (${e.allergens.map(allergenLabel).join(', ').toLowerCase()})`).join(', ')}.`}
          </Notice>
        ) : null}

        <View style={{ flexDirection: wide ? 'row' : 'column', gap: wide ? space.xxl : 0, alignItems: 'flex-start' }}>
          <View style={{ flex: wide ? 1 : undefined, width: wide ? undefined : '100%' }}>
            {groups.map(([group, items]) => (
              <Section key={group} title={group} style={{ marginTop: space.xl }}>
                <Card style={{ paddingVertical: 0, paddingHorizontal: 0 }}>
                  {items.map((i, idx) => {
                    const on = picked.has(i.key);
                    return (
                      <Pressable
                        key={i.key}
                        disabled={i.bought}
                        onPress={() => toggle(i.key)}
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: on || i.bought, disabled: i.bought }}
                        accessibilityLabel={`${i.name}, ${money(i.price?.pence)}`}
                        style={({ hovered, focused }: any) => [
                          { flexDirection: 'row', gap: space.md, alignItems: 'center', paddingVertical: space.md, paddingHorizontal: space.lg, borderTopWidth: idx ? 1 : 0, borderTopColor: colors.sunk },
                          hovered && !i.bought && { backgroundColor: colors.ground },
                          focused && focusRing,
                        ]}>
                        <View style={{ width: 22, height: 22, borderRadius: 5, borderWidth: 2, borderColor: i.bought ? colors.inkFaint : colors.ink, backgroundColor: on ? colors.ink : i.bought ? colors.sunk : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
                          {on || i.bought ? (
                            <T v="tiny" color={i.bought ? colors.inkSoft : '#fff'}>
                              ✓
                            </T>
                          ) : null}
                        </View>
                        <View style={{ flex: 1 }}>
                          <T v="bodyStrong" color={i.bought ? colors.inkSoft : colors.ink} style={i.bought ? { textDecorationLine: 'line-through' } : undefined}>
                            {i.name}
                          </T>
                          <T v="small" color={colors.inkSoft} numberOfLines={1}>
                            {[i.price?.sourceType === 'live' ? i.price.pack ?? i.pack : i.pack, `for ${i.recipes.slice(0, 2).join(', ')}${i.recipes.length > 2 ? ` and ${i.recipes.length - 2} more` : ''}`].filter(Boolean).join(', ')}
                          </T>
                          {i.flatmateBought && !i.bought ? (
                            <T v="smallStrong" color={colors.beet}>
                              {`${i.flatmateBought} already bought this this week`}
                            </T>
                          ) : null}
                          {i.price?.inStock === false ? (
                            <T v="small" color={colors.beet}>
                              Out of stock on the website when checked
                            </T>
                          ) : null}
                        </View>
                        <View style={{ alignItems: 'flex-end' }}>
                          {i.price?.discountPct ? (
                            <>
                              <Sticker small>{money(i.price.pence)}</Sticker>
                              <T v="tiny" color={colors.inkSoft} style={{ textDecorationLine: 'line-through', marginTop: 2 }} tabular>
                                {money(i.price.regularPence)}
                              </T>
                            </>
                          ) : (
                            <T v="bodyStrong" tabular color={i.bought ? colors.inkSoft : colors.ink}>
                              {money(i.price?.pence)}
                            </T>
                          )}
                          {i.price?.sourceType === 'fallback' ? (
                            <T v="tiny" color={colors.inkSoft}>
                              rough guess
                            </T>
                          ) : i.price?.sourceType === 'live' ? (
                            <T v="tiny" color={colors.inkSoft}>
                              shop price, checked {shortDate(i.price.asOf)}
                            </T>
                          ) : null}
                        </View>
                      </Pressable>
                    );
                  })}
                </Card>
              </Section>
            ))}
          </View>

          <View style={{ width: wide ? 280 : '100%' }}>
            <Section title={`Already have (${have.length})`} style={{ marginTop: space.xl }} action={!wide && have.length ? <Button label={showHave ? 'Hide' : 'Show'} kind="quiet" small onPress={() => setShowHave((x) => !x)} /> : null}>
              {wide || showHave ? (
                <View style={{ gap: 6 }}>
                  {have.map((i) => (
                    <T key={i.key} v="small" color={colors.inkSoft}>
                      {`${i.inventoryName ?? i.name}${i.sharedBy ? ` (${i.sharedBy}'s, shared)` : ''}`}
                    </T>
                  ))}
                  {have.length === 0 ? (
                    <T v="small" color={colors.inkSoft}>
                      Nothing from your pantry is in this week&apos;s recipes.
                    </T>
                  ) : null}
                </View>
              ) : (
                <T v="small" color={colors.inkSoft} numberOfLines={2}>
                  {have.map((i) => i.inventoryName ?? i.name).join(', ') || 'Nothing from your pantry this week.'}
                </T>
              )}
            </Section>
            <T v="tiny" color={colors.inkSoft} style={{ marginTop: space.xl }}>
              {liveCount
                ? `${liveCount} of ${toBuy.length} prices were read from ${list.chainName}'s website on the date shown. The other ${list.estimatedItems} are estimates from Scran's sample price list${asOf ? `, last updated ${shortDate(asOf)}` : ''}. Prices change, so check the shelf before you buy.`
                : `Every price here is an estimate from Scran's sample price list${asOf ? `, last updated ${shortDate(asOf)}` : ''}, not a live shop price. Check the shelf before you buy.`}
            </T>
          </View>
        </View>
      </Screen>

      {picked.size ? (
        <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: space.md, alignItems: 'center' }} pointerEvents="box-none">
          <View style={{ width: '100%', maxWidth: 640, flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: colors.ink, borderRadius: radius.lg, padding: space.md, paddingLeft: space.lg }}>
            <T v="bodyStrong" color="#fff" style={{ flex: 1 }} tabular>
              {picked.size} ticked, {money(pickedTotal)}
            </T>
            <Button label="Mark as bought" kind="secondary" onPress={markBought} loading={busy} small style={{ backgroundColor: colors.sticker, borderColor: colors.sticker }} />
          </View>
        </View>
      ) : null}
    </View>
  );
}
