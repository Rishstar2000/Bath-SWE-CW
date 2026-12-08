// Deals near you (FR-4.4). Opt-in on the You screen. While Scran is open, the phone's position is
// checked when it moves about 150 m (or every few minutes), and the server answers with deals on
// things still on this week's list at shops within 400 m. Each shop alerts at most once a day.
// Location is never stored: it goes in one request and the answer comes back.
import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { T } from '@/components/ui';
import { api } from '@/lib/api';
import { distance, money } from '@/lib/format';
import { onSettings, readSettings } from '@/lib/settings';
import { colors, radius, space } from '@/theme';

type Shop = { id: string; name: string; chainName: string; distanceMetres: number; deals: { itemKey: string; name: string; pence: number; regularPence: number; discountPct: number }[] };

const SEEN_KEY = 'scran:near-deals-seen';
const MIN_MOVE = 150;
const MIN_GAP_MS = 3 * 60 * 1000;

function metres(a: GeolocationCoordinates, b: GeolocationCoordinates) {
  const R = 6371000;
  const r = (d: number) => (d * Math.PI) / 180;
  const dLat = r(b.latitude - a.latitude);
  const dLng = r(b.longitude - a.longitude);
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(r(a.latitude)) * Math.cos(r(b.latitude)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

function seenToday(id: string) {
  const day = new Date().toISOString().slice(0, 10);
  try {
    const seen = JSON.parse(localStorage.getItem(SEEN_KEY) || '{}');
    if (seen.day !== day) return { has: false, mark: () => localStorage.setItem(SEEN_KEY, JSON.stringify({ day, ids: [id] })) };
    return { has: seen.ids.includes(id), mark: () => localStorage.setItem(SEEN_KEY, JSON.stringify({ day, ids: [...seen.ids, id] })) };
  } catch {
    return { has: false, mark: () => {} };
  }
}

async function notify(shop: Shop) {
  const body = shop.deals.slice(0, 3).map((d) => `${d.name} ${money(d.pence)} (was ${money(d.regularPence)})`).join(', ');
  const title = `${shop.chainName}, ${distance(shop.distanceMetres)} away, has deals on your list`;
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) await reg.showNotification(title, { body, tag: `near-${shop.id}`, data: { url: '/list' }, icon: '/icon-192.png' });
    else new Notification(title, { body, tag: `near-${shop.id}` });
  } catch {}
}

export function NearDeals() {
  const [on, setOn] = useState(() => readSettings().nearDeals);
  const [shop, setShop] = useState<Shop | null>(null);
  const last = useRef<{ at: number; coords: GeolocationCoordinates } | null>(null);

  useEffect(() => onSettings((s) => setOn(s.nearDeals)), []);

  useEffect(() => {
    if (!on || Platform.OS !== 'web' || !('geolocation' in navigator)) return;
    const id = navigator.geolocation.watchPosition(
      async (p) => {
        const prev = last.current;
        if (prev && metres(prev.coords, p.coords) < MIN_MOVE && Date.now() - prev.at < MIN_GAP_MS) return;
        last.current = { at: Date.now(), coords: p.coords };
        try {
          const { shops } = await api<{ shops: Shop[] }>(`/api/deals/nearby?lat=${p.coords.latitude.toFixed(5)}&lng=${p.coords.longitude.toFixed(5)}`);
          const fresh = shops.find((s) => !seenToday(s.id).has);
          if (!fresh) return;
          seenToday(fresh.id).mark();
          setShop(fresh);
          if (document.visibilityState !== 'visible') notify(fresh);
        } catch {}
      },
      () => {},
      { enableHighAccuracy: false, maximumAge: 60000, timeout: 30000 },
    );
    return () => navigator.geolocation.clearWatch(id);
  }, [on]);

  if (!shop) return null;
  return (
    <View style={{ position: 'absolute', top: space.md, left: space.md, right: space.md, alignItems: 'center', zIndex: 20 }} pointerEvents="box-none">
      <View role="status" style={{ width: '100%', maxWidth: 560, backgroundColor: colors.ink, borderRadius: radius.lg, padding: space.lg, flexDirection: 'row', gap: space.md, alignItems: 'center' }}>
        <View style={{ flex: 1 }}>
          <T v="smallStrong" color="#fff">
            {`${shop.chainName}, ${distance(shop.distanceMetres)} away`}
          </T>
          <T v="small" color="#fff">
            {shop.deals.slice(0, 3).map((d) => `${d.name} ${money(d.pence)}`).join(', ')}
          </T>
        </View>
        <Pressable onPress={() => { setShop(null); router.push('/list'); }} accessibilityRole="button" style={{ paddingVertical: 8, paddingHorizontal: space.md, borderRadius: radius.md, backgroundColor: colors.sticker }}>
          <T v="smallStrong">See list</T>
        </Pressable>
        <Pressable onPress={() => setShop(null)} accessibilityRole="button" accessibilityLabel="Dismiss" style={{ padding: 8 }}>
          <T v="smallStrong" color="#fff">✕</T>
        </Pressable>
      </View>
    </View>
  );
}
