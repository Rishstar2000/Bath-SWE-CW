import { Pressable, Platform, StyleSheet, View } from 'react-native';
import { router, usePathname } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { T } from './ui';
import { colors, space } from '@/theme';

export const PRIMARY = [
  { href: '/', label: 'Today' },
  { href: '/plan', label: 'Plan' },
  { href: '/list', label: 'List' },
  { href: '/pantry', label: 'Pantry' },
  { href: '/map', label: 'Shops' },
] as const;

export const SECONDARY = [
  { href: '/budget', label: 'Budget' },
  { href: '/nutrition', label: 'Nutrition' },
  { href: '/alerts', label: 'Alerts' },
  { href: '/profile', label: 'You' },
] as const;

function isActive(path: string, href: string) {
  if (href === '/') return path === '/';
  return path === href || path.startsWith(`${href}/`) || (href === '/plan' && path.startsWith('/recipe'));
}

const focusRing = {} // focus ring comes from global.css :focus-visible;

export function BottomBar({ unread }: { unread: number }) {
  const path = usePathname();
  const insets = useSafeAreaInsets();
  return (
    <View style={[s.bar, { paddingBottom: Math.max(insets.bottom, 8) }]} role="navigation" aria-label="Main">
      {PRIMARY.map((t) => {
        const on = isActive(path, t.href);
        return (
          <Pressable
            key={t.href}
            onPress={() => router.navigate(t.href as any)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            style={({ focused }: any) => [s.tab, focused && focusRing]}>
            <View style={[s.tick, on && { backgroundColor: colors.beet }]} />
            <T v="smallStrong" color={on ? colors.ink : colors.inkSoft}>
              {t.label}
            </T>
          </Pressable>
        );
      })}
    </View>
  );
}

export function SideRail({ unread, name }: { unread: number; name?: string }) {
  const path = usePathname();
  const item = (t: { href: string; label: string }, badge?: number) => {
    const on = isActive(path, t.href);
    return (
      <Pressable
        key={t.href}
        onPress={() => router.navigate(t.href as any)}
        accessibilityRole="link"
        accessibilityState={{ selected: on }}
        style={({ hovered, focused }: any) => [s.railItem, on ? s.railOn : hovered ? { backgroundColor: colors.sunk } : null, focused && focusRing]}>
        <T v="bodyStrong" color={on ? colors.ink : colors.inkSoft}>
          {t.label}
        </T>
        {badge ? (
          <View style={s.badge}>
            <T v="tiny" color="#fff" tabular>
              {badge}
            </T>
          </View>
        ) : null}
      </Pressable>
    );
  };
  return (
    <View style={s.rail} role="navigation" aria-label="Main">
      <T v="title" style={{ marginBottom: space.xxl, paddingHorizontal: space.md }}>
        Scran
      </T>
      {PRIMARY.map((t) => item(t))}
      <View style={{ height: space.xl }} />
      {SECONDARY.map((t) => item(t, t.href === '/alerts' ? unread : undefined))}
      <View style={{ flex: 1 }} />
      {name ? (
        <T v="small" color={colors.inkSoft} style={{ paddingHorizontal: space.md }}>
          Signed in as {name}
        </T>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
    paddingTop: 2,
  },
  tab: { flex: 1, alignItems: 'center', paddingTop: 0, paddingBottom: 10, minHeight: 50, justifyContent: 'flex-start' },
  tick: { width: 22, height: 3, borderRadius: 2, marginBottom: 10, backgroundColor: 'transparent' },
  rail: { width: 232, paddingTop: space.xxl, paddingBottom: space.xl, paddingHorizontal: space.md, borderRightWidth: StyleSheet.hairlineWidth, borderRightColor: colors.line, backgroundColor: colors.ground },
  railItem: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 10, paddingHorizontal: space.md, borderRadius: 8, marginBottom: 2 },
  railOn: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line },
  badge: { backgroundColor: colors.beet, borderRadius: 999, minWidth: 20, height: 20, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center' },
});
