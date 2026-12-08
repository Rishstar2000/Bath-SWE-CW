// Shop trips (FR-4.2, AT-02C): one shop against a split between two nearby shops, with the walk
// or bus fare counted. The user ranks what matters (price, fewer shops, shorter trip) and Scran
// orders the options by that ranking. A split is only called cheaper if it still is after travel.
import { useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { Button, Card, Chip, Notice, Segmented, T } from '@/components/ui';
import { api } from '@/lib/api';
import { distance, minutes as mins, money } from '@/lib/format';
import { colors, radius, space } from '@/theme';

type Goal = 'price' | 'shops' | 'distance';
type Prefs = { rank: Goal[]; maxShops: 1 | 2; travel: 'walk' | 'bus' | 'bike'; farePence: number };
type Option = {
  id: string;
  shops: { id: string; chain: string; chainName: string; name: string; lat: number; lng: number; items: { key: string; name: string; pence: number }[] }[];
  goodsPence: number;
  travelPence: number;
  totalPence: number;
  distanceMetres: number;
  minutes: number;
  livePrices: number;
  itemCount: number;
  cheaperThanOneShop: boolean;
  savingVsBestSinglePence: number;
};
type Route = { distanceMetres: number; durationSeconds: number; steps: { instruction: string; distanceMetres: number }[] };

const GOAL_LABEL: Record<Goal, string> = { price: 'Cheapest overall', shops: 'Fewest shops', distance: 'Shortest trip' };

function here(): Promise<{ lat: number; lng: number }> {
  return new Promise((resolve, reject) => {
    if (Platform.OS !== 'web' || !('geolocation' in navigator)) return reject(new Error('Location is not available here.'));
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => reject(new Error('Scran needs your location to find shops near you. Allow it in your browser settings.')),
      { timeout: 15000, maximumAge: 300000 },
    );
  });
}

export function ShopMix() {
  const [open, setOpen] = useState(false);
  const [prefs, setPrefs] = useState<Prefs | null>(null);
  const [options, setOptions] = useState<Option[] | null>(null);
  const [home, setHome] = useState<{ lat: number; lng: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [route, setRoute] = useState<{ id: string; route?: Route; error?: string } | null>(null);

  const load = async (pos = home) => {
    setBusy(true);
    setError(null);
    try {
      const where = pos ?? (await here());
      setHome(where);
      const res = await api<{ prefs: Prefs; options: Option[] }>(`/api/shopping-list/options?lat=${where.lat.toFixed(5)}&lng=${where.lng.toFixed(5)}`);
      setPrefs(res.prefs);
      setOptions(res.options);
      if (!res.options.length) setError('No shops with prices found within 3 km.');
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const savePrefs = async (next: Partial<Prefs>) => {
    const merged = { ...prefs!, ...next };
    setPrefs(merged);
    try {
      await api('/api/me/route-prefs', { method: 'PUT', body: merged });
      await load();
    } catch (e: any) {
      setError(e.message);
    }
  };

  const moveUp = (g: Goal) => {
    const r = [...prefs!.rank];
    const i = r.indexOf(g);
    if (i <= 0) return;
    [r[i - 1], r[i]] = [r[i], r[i - 1]];
    savePrefs({ rank: r });
  };

  const showRoute = async (o: Option) => {
    if (route?.id === o.id) return setRoute(null);
    setRoute({ id: o.id });
    try {
      const stops = o.shops.map((s) => `${s.lat.toFixed(5)},${s.lng.toFixed(5)}`).join(';');
      const mode = prefs?.travel === 'bike' ? 'bike' : 'foot';
      const { route: r } = await api<{ route: Route }>(`/api/stores/route/multi?fromLat=${home!.lat.toFixed(5)}&fromLng=${home!.lng.toFixed(5)}&stops=${encodeURIComponent(stops)}&mode=${mode}`);
      setRoute({ id: o.id, route: r });
    } catch (e: any) {
      setRoute({ id: o.id, error: e.message });
    }
  };

  if (!open) {
    return (
      <Card style={{ marginTop: space.xl }}>
        <T v="bodyStrong">Is it worth going to two shops?</T>
        <T v="small" color={colors.inkSoft} style={{ marginTop: 2, marginBottom: space.md }}>
          Compare one shop against splitting the list between two near you, with the walk or bus fare counted.
        </T>
        <Button label="Compare shop trips" kind="secondary" small onPress={() => { setOpen(true); load(); }} style={{ alignSelf: 'flex-start' }} />
      </Card>
    );
  }

  return (
    <Card style={{ marginTop: space.xl }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <T v="heading">Shop trips near you</T>
        <Button label="Close" kind="quiet" small onPress={() => setOpen(false)} />
      </View>

      {prefs ? (
        <View style={{ marginTop: space.md, gap: space.md }}>
          <View>
            <T v="smallStrong" style={{ marginBottom: space.xs }}>
              What matters most
            </T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs, alignItems: 'center' }}>
              {prefs.rank.map((g, i) => (
                <Pressable
                  key={g}
                  onPress={() => moveUp(g)}
                  disabled={i === 0}
                  accessibilityRole="button"
                  accessibilityLabel={i === 0 ? `${GOAL_LABEL[g]}, ranked first` : `${GOAL_LABEL[g]}, ranked ${i + 1}. Move up`}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6, paddingHorizontal: space.md, borderRadius: radius.pill, borderWidth: 1.5, borderColor: i === 0 ? colors.ink : colors.line, backgroundColor: colors.surface }}>
                  <T v="tiny" color={colors.inkSoft} tabular>
                    {i + 1}
                  </T>
                  <T v="smallStrong">{GOAL_LABEL[g]}</T>
                  {i > 0 ? <T v="tiny" color={colors.inkSoft}>↑</T> : null}
                </Pressable>
              ))}
            </View>
            <T v="tiny" color={colors.inkSoft} style={{ marginTop: 4 }}>
              Tap a goal to move it up.
            </T>
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.lg }}>
            <View>
              <T v="smallStrong" style={{ marginBottom: space.xs }}>
                Getting there
              </T>
              <Segmented label="Getting there" value={prefs.travel} onChange={(t) => savePrefs({ travel: t, farePence: t === 'bus' ? prefs.farePence || 200 : 0 })} options={[{ key: 'walk', label: 'Walk' }, { key: 'bike', label: 'Bike' }, { key: 'bus', label: 'Bus' }]} />
            </View>
            <View>
              <T v="smallStrong" style={{ marginBottom: space.xs }}>
                Shops at most
              </T>
              <View style={{ flexDirection: 'row', gap: space.xs }}>
                <Chip label="1" selected={prefs.maxShops === 1} onPress={() => savePrefs({ maxShops: 1 })} />
                <Chip label="2" selected={prefs.maxShops === 2} onPress={() => savePrefs({ maxShops: 2 })} />
              </View>
            </View>
          </View>
          {prefs.travel === 'bus' ? (
            <T v="tiny" color={colors.inkSoft}>
              {`Counting ${money(prefs.farePence)} a bus journey (the England £2 single cap): there, between shops and home.`}
            </T>
          ) : null}
        </View>
      ) : null}

      {error ? <Notice tone="error" style={{ marginTop: space.md }}>{error}</Notice> : null}
      {busy && !options ? (
        <T v="small" color={colors.inkSoft} style={{ marginTop: space.md }}>
          Finding shops near you…
        </T>
      ) : null}

      {options?.map((o, idx) => (
        <View key={o.id} style={{ marginTop: space.lg, paddingTop: space.lg, borderTopWidth: 1, borderColor: colors.line, opacity: busy ? 0.5 : 1 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.md }}>
            <View style={{ flex: 1 }}>
              <T v="bodyStrong">
                {idx === 0 ? 'Best for you: ' : ''}
                {o.shops.map((s) => s.chainName).join(' then ')}
              </T>
              <T v="small" color={colors.inkSoft} tabular>
                {`${money(o.goodsPence)} food${o.travelPence ? ` + ${money(o.travelPence)} fares` : ''}, ${distance(o.distanceMetres)} round trip, about ${o.minutes} min with shopping`}
              </T>
            </View>
            <T v="heading" tabular>
              {money(o.totalPence)}
            </T>
          </View>
          {o.shops.length > 1 ? (
            <>
              <T v="small" color={o.cheaperThanOneShop ? colors.ink : colors.beet} style={{ marginTop: space.xs }}>
                {o.cheaperThanOneShop
                  ? `Saves ${money(o.savingVsBestSinglePence)} against the cheapest single shop, travel included.`
                  : `Costs ${money(-o.savingVsBestSinglePence)} more than one shop once travel is counted.`}
              </T>
              {o.shops.map((s) => (
                <T key={s.id} v="tiny" color={colors.inkSoft} style={{ marginTop: 2 }}>
                  {`${s.chainName}: ${s.items.map((i) => i.name).join(', ')}`}
                </T>
              ))}
            </>
          ) : null}
          {o.livePrices < o.itemCount ? (
            <T v="tiny" color={colors.inkSoft} style={{ marginTop: 2 }}>
              {o.livePrices ? `${o.livePrices} of ${o.itemCount} prices from shop websites, the rest estimated.` : 'Prices estimated.'}
            </T>
          ) : null}
          <Button label={route?.id === o.id ? 'Hide route' : 'Route'} kind="quiet" small onPress={() => showRoute(o)} style={{ alignSelf: 'flex-start', marginTop: space.xs }} />
          {route?.id === o.id ? (
            route.error ? (
              <Notice tone="error">{route.error}</Notice>
            ) : route.route ? (
              <View style={{ gap: 4, marginTop: space.xs }}>
                <T v="smallStrong" tabular>
                  {`${distance(route.route.distanceMetres)} to the last shop, ${mins(route.route.durationSeconds)}`}
                </T>
                {route.route.steps.slice(0, 14).map((s, i) => (
                  <T key={i} v="small" color={colors.inkSoft}>
                    {`${s.instruction}${s.distanceMetres ? `, ${distance(s.distanceMetres)}` : ''}`}
                  </T>
                ))}
                <T v="tiny" color={colors.inkSoft}>
                  Route from OpenStreetMap contributors via FOSSGIS.
                </T>
              </View>
            ) : (
              <T v="small" color={colors.inkSoft}>Working out the route…</T>
            )
          ) : null}
        </View>
      ))}
      {options?.length ? (
        <T v="tiny" color={colors.inkSoft} style={{ marginTop: space.lg }}>
          Distances are straight-line estimates with a third added for streets. Your location is used for this search only and not stored.
        </T>
      ) : null}
    </Card>
  );
}
