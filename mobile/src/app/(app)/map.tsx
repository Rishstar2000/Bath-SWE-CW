import { useCallback, useEffect, useMemo, useState } from 'react';
import { Linking, Platform, Pressable, View, useWindowDimensions } from 'react-native';
import StoreMap from '@/components/storeMap';
import { Button, Card, Empty, Loading, Notice, Screen, Segmented, Sticker, T } from '@/components/ui';
import { api } from '@/lib/api';
import { distance, minutes, money } from '@/lib/format';
import { colors, radius, space } from '@/theme';

type Store = { id: string; name: string; chain: string | null; chainName: string | null; lat: number; lng: number; address: string | null; distanceMetres: number };
type Route = { distanceMetres: number; durationSeconds: number; geometry: [number, number][]; steps: { instruction: string; distanceMetres: number }[]; mode: string };

// University of Bath, used when location is unavailable or refused.
const CAMPUS = { lat: 51.3782, lng: -2.3264, label: 'University of Bath campus' };

const focusRing = {} // focus ring comes from global.css :focus-visible;

export default function Shops() {
  const [here, setHere] = useState<{ lat: number; lng: number; label: string } | null>(null);
  const [locating, setLocating] = useState(false);
  const [stores, setStores] = useState<Store[] | null>(null);
  const [source, setSource] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [route, setRoute] = useState<Route | null>(null);
  const [routing, setRouting] = useState(false);
  const [mode, setMode] = useState<'foot' | 'bike'>('foot');
  const [listTotals, setListTotals] = useState<Record<string, number>>({});
  const [deals, setDeals] = useState<Record<string, number>>({});
  const { width } = useWindowDimensions();
  const wide = width >= 900;

  const locate = useCallback(() => {
    setError(null);
    if (Platform.OS !== 'web' || !navigator.geolocation) {
      setHere(CAMPUS);
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setHere({ lat: p.coords.latitude, lng: p.coords.longitude, label: 'Your location' });
        setLocating(false);
      },
      () => {
        setHere(CAMPUS);
        setError("Couldn't get your location, so this shows shops near the University of Bath.");
        setLocating(false);
      },
      { timeout: 8000, maximumAge: 300000 },
    );
  }, []);

  useEffect(() => {
    api<{ list: { totals: { chain: string; pence: number }[] } | null }>('/api/shopping-list')
      .then((r) => setListTotals(Object.fromEntries((r.list?.totals ?? []).map((t) => [t.chain, t.pence]))))
      .catch(() => {});
  }, []);

  const [shownFor, setShownFor] = useState(here);
  if (here !== shownFor) {
    setShownFor(here);
    setStores(null);
    setSelected(null);
    setRoute(null);
  }

  useEffect(() => {
    if (!here) return;
    api<{ stores: Store[]; source: string }>(`/api/stores/nearby?lat=${here.lat.toFixed(4)}&lng=${here.lng.toFixed(4)}&radius=3000`)
      .then((r) => {
        setStores(r.stores);
        setSource(r.source);
        const chains = [...new Set(r.stores.map((s) => s.chain).filter(Boolean))] as string[];
        if (chains.length)
          api<{ discounts: Record<string, any[]> }>(`/api/food/discounts?chains=${chains.join(',')}`)
            .then((d) => setDeals(Object.fromEntries(Object.entries(d.discounts).map(([k, v]) => [k, v.length]))))
            .catch(() => {});
      })
      .catch((e) => {
        setStores([]);
        setError(e.message);
      });
  }, [here]);

  const pick = useCallback(
    async (id: string, m: 'foot' | 'bike' = mode) => {
      const s = stores?.find((x) => x.id === id);
      if (!s || !here) return;
      setSelected(id);
      setRouting(true);
      setRoute(null);
      try {
        const { route: r } = await api<{ route: Route }>(`/api/stores/route?fromLat=${here.lat}&fromLng=${here.lng}&toLat=${s.lat}&toLng=${s.lng}&mode=${m}`);
        setRoute(r);
      } catch (e: any) {
        setError(e.message);
      } finally {
        setRouting(false);
      }
    },
    [stores, here, mode],
  );

  const ranked = useMemo(() => {
    if (!stores) return [];
    return stores.slice(0, 12);
  }, [stores]);
  const cheapestChain = useMemo(() => {
    const present = ranked.filter((s) => s.chain && listTotals[s.chain] != null);
    if (!present.length) return null;
    return present.reduce((a, b) => (listTotals[b.chain!] < listTotals[a.chain!] ? b : a)).chain;
  }, [ranked, listTotals]);
  const sel = stores?.find((s) => s.id === selected) ?? null;

  if (!here) {
    return (
      <Screen title="Shops nearby" intro="Supermarkets within a short walk, what your list would cost at each and how to get there.">
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          <Button label="Use my location" onPress={locate} loading={locating} />
          <Button label="Use University of Bath" kind="secondary" onPress={() => setHere(CAMPUS)} />
        </View>
        <T v="small" color={colors.inkSoft} style={{ marginTop: space.lg, maxWidth: 480 }}>
          Your location stays on your phone. Scran sends only a rounded position, about a kilometre wide, to OpenStreetMap to find shops, and never saves it.
        </T>
      </Screen>
    );
  }

  return (
    <Screen title="Shops nearby" intro={`Near ${here.label.toLowerCase() === 'your location' ? 'you' : here.label}.`} wide right={<Button label="Change" kind="quiet" small onPress={() => setHere(null)} />}>
      {error ? <Notice tone="warn" style={{ marginBottom: space.lg }}>{error}</Notice> : null}
      <View style={{ flexDirection: wide ? 'row' : 'column', gap: space.xl }}>
        <View style={{ flex: wide ? 1.3 : undefined }}>
          <StoreMap center={here} stores={ranked} selectedId={selected} route={route?.geometry ?? null} onSelect={(id) => pick(id)} height={wide ? 520 : 300} />
          <T v="tiny" color={colors.inkSoft} style={{ marginTop: space.sm }}>
            Shops from {source || 'OpenStreetMap'}. Walking routes from OSRM.
          </T>
          {sel ? (
            <Card style={{ marginTop: space.lg }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: space.md, flexWrap: 'wrap' }}>
                <View style={{ flex: 1, minWidth: 180 }}>
                  <T v="heading">{sel.name}</T>
                  {sel.address ? (
                    <T v="small" color={colors.inkSoft}>
                      {sel.address}
                    </T>
                  ) : null}
                </View>
                <Segmented
                  label="Travel mode"
                  value={mode}
                  onChange={(m) => {
                    setMode(m);
                    pick(sel.id, m);
                  }}
                  options={[
                    { key: 'foot', label: 'Walk' },
                    { key: 'bike', label: 'Cycle' },
                  ]}
                />
              </View>
              {routing ? <Loading label="Finding a route" /> : null}
              {route ? (
                <>
                  <T v="title" tabular style={{ marginTop: space.md }}>
                    {minutes(route.durationSeconds)}
                  </T>
                  <T v="small" color={colors.inkSoft} tabular>
                    {distance(route.distanceMetres)} {route.mode === 'bike' ? 'by bike' : 'on foot'}
                  </T>
                  <View style={{ marginTop: space.md, gap: 6 }}>
                    {route.steps.slice(0, 8).map((s, i) => (
                      <View key={i} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.md }}>
                        <T v="small" style={{ flex: 1 }}>
                          {s.instruction}
                        </T>
                        {s.distanceMetres ? (
                          <T v="small" color={colors.inkSoft} tabular>
                            {distance(s.distanceMetres)}
                          </T>
                        ) : null}
                      </View>
                    ))}
                  </View>
                </>
              ) : null}
              <Button
                label="Open in maps"
                kind="secondary"
                small
                style={{ marginTop: space.lg, alignSelf: 'flex-start' }}
                onPress={() => Linking.openURL(`https://www.openstreetmap.org/directions?engine=fossgis_osrm_${mode}&route=${here.lat}%2C${here.lng}%3B${sel.lat}%2C${sel.lng}`)}
              />
            </Card>
          ) : null}
        </View>

        <View style={{ flex: wide ? 1 : undefined }}>
          {stores === null ? (
            <Loading label="Finding shops" />
          ) : stores.length === 0 ? (
            <Empty title="No supermarkets found within 3 km" body="Try another location." />
          ) : (
            <View style={{ gap: space.sm }}>
              {ranked.map((s) => {
                const on = s.id === selected;
                const total = s.chain ? listTotals[s.chain] : undefined;
                return (
                  <Pressable
                    key={s.id}
                    onPress={() => pick(s.id)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                    accessibilityLabel={`${s.name}, ${distance(s.distanceMetres)} away`}
                    style={({ hovered, focused }: any) => [
                      { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1.5, borderColor: on ? colors.ink : hovered ? colors.inkFaint : colors.line, padding: space.md },
                      focused && focusRing,
                    ]}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.md }}>
                      <T v="bodyStrong" style={{ flex: 1 }} numberOfLines={1}>
                        {s.name}
                      </T>
                      <T v="small" color={colors.inkSoft} tabular>
                        {distance(s.distanceMetres)}
                      </T>
                    </View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: 4, flexWrap: 'wrap' }}>
                      {total != null ? (
                        <T v="small" color={colors.inkSoft} tabular>
                          Your list here: <T v="smallStrong" tabular>{money(total)}</T>
                          {s.chain === cheapestChain ? ', cheapest nearby' : ''}
                        </T>
                      ) : (
                        <T v="small" color={colors.inkSoft}>
                          {s.chainName ? 'Make a plan to compare your list' : 'No price data for this shop'}
                        </T>
                      )}
                      {s.chain && deals[s.chain] ? <Sticker small>{`${deals[s.chain]} reduced`}</Sticker> : null}
                    </View>
                  </Pressable>
                );
              })}
            </View>
          )}
        </View>
      </View>
    </Screen>
  );
}
