import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Image } from 'expo-image';
import { Button, Card, Chip, Empty, Field, Loading, Notice, Screen, Section, Segmented, Sticker, T } from '@/components/ui';
import { BarcodeScan, ReceiptScan } from '@/components/scan';
import { api } from '@/lib/api';
import { useApi } from '@/lib/useApi';
import { addDaysIso, expiryText, money, shortDate, todayIso } from '@/lib/format';
import { allergenLabel } from '@/lib/meta';
import { colors, radius, space } from '@/theme';

type Item = { id: string; name: string; quantity: number; unit: string; category: string; expiryDate: string | null; status: string; daysLeft: number | null; pricePence?: number | null; source?: string; shared?: boolean };
type Product = { code: string; name: string; brand: string | null; quantity: string | null; image: string | null; allergens: string[]; allergensKnown?: boolean; nutriscore: string | null; kcalPer100g: number | null };

const QUICK = [
  { label: 'Today', days: 0 },
  { label: 'In 2 days', days: 2 },
  { label: 'In a week', days: 7 },
  { label: 'In 2 weeks', days: 14 },
];

const focusRing = {} // focus ring comes from global.css :focus-visible;

function AddForm({ onAdded, onClose }: { onAdded: (i: Item) => void; onClose: () => void }) {
  const [name, setName] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [unit, setUnit] = useState('');
  const [expiry, setExpiry] = useState<string>(addDaysIso(todayIso(), 7));
  const [noDate, setNoDate] = useState(false);
  const [price, setPrice] = useState('');
  const [results, setResults] = useState<Product[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [picked, setPicked] = useState<Product | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const nameRef = useRef<any>(null);

  useEffect(() => {
    nameRef.current?.focus();
  }, []);

  const search = async () => {
    if (name.trim().length < 2) return;
    setSearching(true);
    setSearchError(null);
    try {
      const res = await api<{ products: Product[] }>(`/api/food/products?q=${encodeURIComponent(name.trim())}`);
      setResults(res.products);
      if (!res.products.length) setSearchError('No products found. You can still add it as typed.');
    } catch (e: any) {
      setSearchError(e.message);
    } finally {
      setSearching(false);
    }
  };

  const save = async () => {
    setBusy(true);
    setErrors({});
    try {
      const { item } = await api<{ item: Item }>('/api/inventory', {
        method: 'POST',
        body: { name: name.trim(), quantity: Number(quantity) || 1, unit: unit.trim() || 'item', expiryDate: noDate ? null : expiry, pricePence: price.trim() ? Math.round(Number(price) * 100) : null, source: 'manual' },
      });
      onAdded(item);
    } catch (e: any) {
      setErrors(e.fields ?? { name: e.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card style={{ marginBottom: space.xl }}>
      <T v="heading" style={{ marginBottom: space.lg }}>
        Add food
      </T>
      <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'flex-end' }}>
        <View style={{ flex: 1 }}>
          <Field ref={nameRef} label="What is it?" value={name} onChangeText={(v) => { setName(v); setPicked(null); }} placeholder="Chicken thighs" returnKeyType="search" onSubmitEditing={search} error={errors.name} />
        </View>
        <Button label="Look up" kind="secondary" onPress={search} loading={searching} disabled={name.trim().length < 2} style={{ marginBottom: space.lg }} />
      </View>
      {searchError ? (
        <T v="small" color={colors.inkSoft} style={{ marginTop: -space.sm, marginBottom: space.md }}>
          {searchError}
        </T>
      ) : null}
      {results.length && !picked ? (
        <View style={{ marginTop: -space.sm, marginBottom: space.lg, borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, overflow: 'hidden' }}>
          {results.slice(0, 5).map((p, idx) => (
            <Pressable
              key={p.code}
              onPress={() => {
                setPicked(p);
                setName(p.name);
                if (p.quantity) setUnit(p.quantity);
              }}
              accessibilityRole="button"
              style={({ hovered, focused }: any) => [{ flexDirection: 'row', gap: space.md, alignItems: 'center', padding: space.md, borderTopWidth: idx ? 1 : 0, borderTopColor: colors.sunk, backgroundColor: hovered ? colors.ground : colors.surface }, focused && focusRing]}>
              {p.image ? <Image source={p.image} style={{ width: 36, height: 36, borderRadius: 4 }} contentFit="contain" /> : <View style={{ width: 36, height: 36, borderRadius: 4, backgroundColor: colors.sunk }} />}
              <View style={{ flex: 1 }}>
                <T v="smallStrong" numberOfLines={1}>
                  {p.name}
                </T>
                <T v="tiny" color={colors.inkSoft} numberOfLines={1}>
                  {[p.brand, p.quantity, p.allergensKnown === false ? 'Allergens not checked' : p.allergens.length ? `Contains ${p.allergens.map(allergenLabel).join(', ').toLowerCase()}` : null].filter(Boolean).join(', ')}
                </T>
              </View>
            </Pressable>
          ))}
          <T v="tiny" color={colors.inkSoft} style={{ padding: space.sm, backgroundColor: colors.ground }}>
            Product data from Open Food Facts
          </T>
        </View>
      ) : null}
      {picked ? (
        <Notice style={{ marginTop: -space.sm, marginBottom: space.lg }}>
          {`${picked.name}${picked.brand ? ` by ${picked.brand}` : ''}. ${picked.allergensKnown === false ? 'Allergens could not be checked, so read the label.' : picked.allergens.length ? `Contains ${picked.allergens.map(allergenLabel).join(', ').toLowerCase()}.` : 'No allergens listed.'}${picked.nutriscore ? ` Nutri-Score ${picked.nutriscore}.` : ''}${picked.kcalPer100g != null ? ` ${picked.kcalPer100g} kcal per 100 g.` : ''}`}
        </Notice>
      ) : null}
      <View style={{ flexDirection: 'row', gap: space.md }}>
        <View style={{ width: 110 }}>
          <Field label="How many" value={quantity} onChangeText={(v) => setQuantity(v.replace(/[^0-9.]/g, ''))} keyboardType="decimal-pad" inputMode="decimal" error={errors.quantity} />
        </View>
        <View style={{ flex: 1 }}>
          <Field label="Unit" value={unit} onChangeText={setUnit} placeholder="g, pack, tins" />
        </View>
        <View style={{ width: 120 }}>
          <Field label="Price paid" prefix="£" value={price} onChangeText={(v) => setPrice(v.replace(/[^0-9.]/g, ''))} keyboardType="decimal-pad" inputMode="decimal" placeholder="Optional" error={errors.pricePence} />
        </View>
      </View>
      <T v="smallStrong" style={{ marginBottom: space.sm }}>
        Use by
      </T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginBottom: space.md }}>
        {QUICK.map((q) => {
          const d = addDaysIso(todayIso(), q.days);
          return <Chip key={q.label} label={q.label} selected={!noDate && expiry === d} onPress={() => { setNoDate(false); setExpiry(d); }} />;
        })}
        <Chip label="No date" selected={noDate} onPress={() => setNoDate(true)} />
      </View>
      {!noDate ? (
        <Field label="Date" value={expiry} onChangeText={setExpiry} placeholder="2026-12-14" hint={/^\d{4}-\d{2}-\d{2}$/.test(expiry) ? shortDate(expiry) : 'Year, month, day'} error={errors.expiryDate} />
      ) : null}
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        <Button label="Add to pantry" onPress={save} loading={busy} disabled={!name.trim()} />
        <Button label="Cancel" kind="quiet" onPress={onClose} />
      </View>
    </Card>
  );
}

function Row({ item, onChange, onRemove, first, household }: { item: Item; onChange: (i: Item) => void; onRemove: () => void; first: boolean; household: boolean }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const patch = async (body: any, tag: string) => {
    setBusy(tag);
    try {
      const { item: next } = await api<{ item: Item }>(`/api/inventory/${item.id}`, { method: 'PATCH', body });
      onChange(next);
    } finally {
      setBusy(null);
    }
  };
  const remove = async () => {
    setBusy('remove');
    try {
      await api(`/api/inventory/${item.id}`, { method: 'DELETE' });
      onRemove();
    } finally {
      setBusy(null);
    }
  };
  const status =
    item.daysLeft == null ? (
      <T v="small" color={colors.inkSoft}>No date</T>
    ) : item.daysLeft <= 0 ? (
      <T v="smallStrong" color={colors.beet}>{expiryText(item.daysLeft)}</T>
    ) : item.daysLeft <= 2 ? (
      <Sticker small>{expiryText(item.daysLeft)}</Sticker>
    ) : (
      <T v="small" color={colors.inkSoft}>{item.daysLeft <= 6 ? expiryText(item.daysLeft) : shortDate(item.expiryDate!)}</T>
    );
  return (
    <View style={{ borderTopWidth: first ? 0 : 1, borderTopColor: colors.sunk }}>
      <Pressable
        onPress={() => setOpen((o) => !o)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`${item.name}, ${expiryText(item.daysLeft)}`}
        style={({ hovered, focused }: any) => [{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md, paddingHorizontal: space.lg }, hovered && { backgroundColor: colors.ground }, focused && focusRing]}>
        <View style={{ flex: 1 }}>
          <T v="bodyStrong" numberOfLines={1}>
            {item.name}
          </T>
          <T v="small" color={colors.inkSoft} tabular>
            {[`${item.quantity} ${item.unit}`, item.pricePence != null ? `${money(item.pricePence)} paid` : null, item.shared ? 'shared with your household' : null].filter(Boolean).join(', ')}
          </T>
        </View>
        {status}
      </Pressable>
      {open ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, paddingHorizontal: space.lg, paddingBottom: space.md }}>
          <Button label="Used it up" small onPress={remove} loading={busy === 'remove'} />
          {item.quantity > 1 ? <Button label="Used one" kind="secondary" small onPress={() => patch({ quantity: item.quantity - 1 }, 'one')} loading={busy === 'one'} /> : null}
          <Button label="+2 days" kind="secondary" small onPress={() => patch({ expiryDate: addDaysIso(item.expiryDate ?? todayIso(), 2) }, 'later')} loading={busy === 'later'} />
          <Button label="Froze it" kind="secondary" small onPress={() => patch({ expiryDate: addDaysIso(todayIso(), 90), category: 'frozen' }, 'freeze')} loading={busy === 'freeze'} />
          {household ? (
            <Button label={item.shared ? 'Stop sharing' : 'Share with household'} kind="quiet" small onPress={() => patch({ shared: !item.shared }, 'share')} loading={busy === 'share'} />
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

export default function Pantry() {
  const { data, setData, error, loading, refreshing, refresh } = useApi<{ items: Item[] }>('/api/inventory');
  const [adding, setAdding] = useState<false | 'type' | 'barcode' | 'receipt'>(false);
  const [sort, setSort] = useState<'expiry' | 'name'>('expiry');
  const household = useApi<{ household: { id: string } | null }>('/api/household');
  const inHousehold = Boolean(household.data?.household);
  const [flash, setFlash] = useState<string | null>(null);

  const items = useMemo(() => data?.items ?? [], [data]);
  const groups = useMemo(() => {
    if (sort === 'name') return [['A to Z', [...items].sort((a, b) => a.name.localeCompare(b.name))]] as [string, Item[]][];
    const g: [string, Item[]][] = [
      ['Use soon', items.filter((i) => i.daysLeft != null && i.daysLeft <= 2)],
      ['This week', items.filter((i) => i.daysLeft != null && i.daysLeft > 2 && i.daysLeft <= 7)],
      ['Later', items.filter((i) => i.daysLeft != null && i.daysLeft > 7)],
      ['No date', items.filter((i) => i.daysLeft == null)],
    ];
    return g.filter(([, list]) => list.length);
  }, [items, sort]);

  const replace = (next: Item) => setData((d) => (d ? { ...d, items: d.items.map((i) => (i.id === next.id ? next : i)).sort(sortItems) } : d));
  const removeItem = (id: string) => setData((d) => (d ? { ...d, items: d.items.filter((i) => i.id !== id) } : d));

  if (loading) return <Screen title="Pantry"><Loading /></Screen>;
  const soon = items.filter((i) => i.daysLeft != null && i.daysLeft <= 2).length;

  return (
    <Screen
      title="Pantry"
      intro={items.length ? `${items.length} things in. ${soon ? `${soon} to use in the next two days.` : 'Nothing about to go off.'} Tap one to update it.` : undefined}
      right={null}
      refreshing={refreshing}
      onRefresh={refresh}
      offline={data?.offline}>
      {error && !data ? <Notice tone="error">{error}</Notice> : null}
      {flash ? <Notice style={{ marginBottom: space.lg }}>{flash}</Notice> : null}
      {!adding ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginBottom: space.xl }}>
          <Button label="Add food" onPress={() => { setAdding('type'); setFlash(null); }} />
          <Button label="Scan barcode" kind="secondary" onPress={() => { setAdding('barcode'); setFlash(null); }} />
          <Button label="Scan receipt" kind="secondary" onPress={() => { setAdding('receipt'); setFlash(null); }} />
        </View>
      ) : null}
      {adding === 'barcode' || adding === 'receipt' ? (
        createScan(adding, () => setAdding(false), (_added, message) => {
          setAdding(false);
          setFlash(message);
          refresh();
        })
      ) : null}
      {adding === 'type' ? (
        <AddForm
          onClose={() => setAdding(false)}
          onAdded={(i) => {
            setData((d) => ({ ...(d ?? { items: [] }), items: [...(d?.items ?? []), i].sort(sortItems) }));
            setAdding(false);
            setFlash(`Added ${i.name}.`);
          }}
        />
      ) : null}
      {items.length === 0 && !adding ? (
        <Empty title="Nothing here yet" body="Add what's in your fridge and cupboards. Scran plans meals around food that's about to go off, and leaves it off your shopping list." />
      ) : (
        <>
        {items.length > 1 ? (
          <View style={{ marginBottom: space.lg, alignSelf: 'flex-start' }}>
            <Segmented label="Sort pantry" value={sort} onChange={setSort} options={[{ key: 'expiry', label: 'By use-by date' }, { key: 'name', label: 'A to Z' }]} />
          </View>
        ) : null}
        {groups.map(([title, list], gi) => (
          <Section key={title} title={title} style={gi === 0 ? { marginTop: 0 } : { marginTop: space.xl }}>
            <Card style={{ paddingVertical: 0, paddingHorizontal: 0 }}>
              {list.map((i, idx) => (
                <Row key={i.id} item={i} first={idx === 0} onChange={replace} onRemove={() => removeItem(i.id)} household={inHousehold} />
              ))}
            </Card>
          </Section>
        ))}
        </>
      )}
    </Screen>
  );
}

function createScan(kind: 'barcode' | 'receipt', onClose: () => void, onAdded: (items: { id: string; name: string }[], message: string) => void) {
  return kind === 'barcode' ? <BarcodeScan onClose={onClose} onAdded={onAdded} /> : <ReceiptScan onClose={onClose} onAdded={onAdded} />;
}

function sortItems(a: Item, b: Item) {
  if (a.daysLeft == null && b.daysLeft == null) return a.name.localeCompare(b.name);
  if (a.daysLeft == null) return 1;
  if (b.daysLeft == null) return -1;
  return a.daysLeft - b.daysLeft;
}
