import { ReactNode, forwardRef } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  TextStyle,
  View,
  ViewStyle,
  RefreshControl,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, usePathname } from 'expo-router';
import { colors, font, radius, space, type } from '@/theme';

type Variant = keyof typeof type;

export function T({
  v = 'body',
  color = colors.ink,
  style,
  children,
  numberOfLines,
  tabular,
  selectable,
}: {
  v?: Variant;
  color?: string;
  style?: StyleProp<TextStyle>;
  children: ReactNode;
  numberOfLines?: number;
  tabular?: boolean;
  selectable?: boolean;
}) {
  return (
    <Text
      numberOfLines={numberOfLines}
      selectable={selectable}
      style={[type[v], { color }, tabular && { fontVariant: ['tabular-nums'] }, style]}
      role={v === 'display' || v === 'title' ? 'heading' : undefined}>
      {children}
    </Text>
  );
}

const webFocus = {} // focus ring comes from global.css :focus-visible;

export function Screen({
  title,
  intro,
  back,
  right,
  children,
  refreshing,
  onRefresh,
  offline,
  wide,
}: {
  title?: string;
  intro?: ReactNode;
  back?: boolean | string;
  right?: ReactNode;
  children: ReactNode;
  refreshing?: boolean;
  onRefresh?: () => void;
  offline?: boolean;
  wide?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const path = usePathname();
  // On wide screens every page is one click away in the side rail, so "Back" only adds noise.
  const showBack = back && (width < 900 || typeof back === 'string' || !['/budget', '/alerts', '/profile', '/nutrition'].includes(path));
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.ground }}
      contentContainerStyle={{ paddingTop: insets.top + space.xl, paddingBottom: 120, paddingHorizontal: space.lg }}
      keyboardShouldPersistTaps="handled"
      refreshControl={onRefresh ? <RefreshControl refreshing={Boolean(refreshing)} onRefresh={onRefresh} tintColor={colors.beet} /> : undefined}>
      <View style={{ width: '100%', maxWidth: wide ? 880 : 640, alignSelf: 'center' }}>
        {showBack ? (
          <Pressable
            onPress={() => (typeof back === 'string' ? router.replace(back as any) : router.canGoBack() ? router.back() : router.replace('/'))}
            accessibilityRole="link"
            hitSlop={12}
            style={({ focused }: any) => [{ alignSelf: 'flex-start', marginBottom: space.md, paddingVertical: 4 }, focused && webFocus]}>
            <T v="smallStrong" color={colors.beet}>
              ‹ Back
            </T>
          </Pressable>
        ) : null}
        {offline ? (
          <Notice tone="warn" style={{ marginBottom: space.lg }}>
            You&apos;re offline. This is the copy saved on your phone.
          </Notice>
        ) : null}
        {title ? (
          <View style={styles.screenHead}>
            <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space.md }}>
              <T v="title" style={{ flex: 1 }}>
                {title}
              </T>
              {right}
            </View>
            {intro ? (
              typeof intro === 'string' ? (
                <T v="body" color={colors.inkSoft} style={{ marginTop: space.xs }}>
                  {intro}
                </T>
              ) : (
                intro
              )
            ) : null}
          </View>
        ) : null}
        {children}
      </View>
    </ScrollView>
  );
}

type ButtonKind = 'primary' | 'secondary' | 'quiet' | 'danger';

export function Button({
  label,
  onPress,
  kind = 'primary',
  loading,
  disabled,
  small,
  style,
  accessibilityLabel,
}: {
  label: string;
  onPress?: () => void;
  kind?: ButtonKind;
  loading?: boolean;
  disabled?: boolean;
  small?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}) {
  const isOff = disabled || loading;
  const palette = {
    primary: { bg: colors.beet, bgDown: colors.beetDeep, fg: '#fff', border: colors.beet },
    secondary: { bg: colors.surface, bgDown: colors.sunk, fg: colors.ink, border: colors.line },
    quiet: { bg: 'transparent', bgDown: colors.sunk, fg: colors.beet, border: 'transparent' },
    danger: { bg: colors.surface, bgDown: colors.beetWash, fg: colors.beet, border: colors.beet },
  }[kind];
  return (
    <Pressable
      onPress={onPress}
      disabled={isOff}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: isOff, busy: loading }}
      style={({ pressed, hovered, focused }: any) => [
        styles.button,
        small && styles.buttonSmall,
        { backgroundColor: pressed || hovered ? palette.bgDown : palette.bg, borderColor: palette.border },
        kind === 'quiet' && { paddingHorizontal: space.sm },
        isOff && { opacity: 0.5 },
        focused && webFocus,
        style,
      ]}>
      {loading ? <ActivityIndicator color={palette.fg} size="small" style={{ marginRight: space.sm }} /> : null}
      <T v={small ? 'smallStrong' : 'bodyStrong'} color={palette.fg}>
        {label}
      </T>
    </Pressable>
  );
}

export const Field = forwardRef<any, TextInputProps & { label: string; error?: string; hint?: string; prefix?: string }>(function Field(
  { label, error, hint, prefix, style, ...props },
  ref,
) {
  return (
    <View style={{ marginBottom: space.lg }}>
      <T v="smallStrong" style={{ marginBottom: 6 }}>
        {label}
      </T>
      <View style={[styles.fieldBox, error ? { borderColor: colors.beet } : null]}>
        {prefix ? (
          <T v="body" color={colors.inkSoft} style={{ marginRight: 4 }}>
            {prefix}
          </T>
        ) : null}
        <TextInput
          ref={ref}
          placeholderTextColor={colors.inkFaint}
          aria-label={label}
          style={[styles.fieldInput, Platform.OS === 'web' && ({ outlineStyle: 'none' } as any), style]}
          {...props}
        />
      </View>
      {error ? (
        <T v="small" color={colors.beet} style={{ marginTop: 6 }}>
          {error}
        </T>
      ) : hint ? (
        <T v="small" color={colors.inkSoft} style={{ marginTop: 6 }}>
          {hint}
        </T>
      ) : null}
    </View>
  );
});

export function Card({ children, style, onPress, accessibilityLabel }: { children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void; accessibilityLabel?: string }) {
  if (!onPress) return <View style={[styles.card, style]}>{children}</View>;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={({ pressed, hovered, focused }: any) => [styles.card, (pressed || hovered) && { borderColor: colors.inkFaint }, focused && webFocus, style]}>
      {children}
    </Pressable>
  );
}

export function Section({ title, action, children, style }: { title: string; action?: ReactNode; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ marginTop: space.xxl }, style]}>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: space.md }}>
        <T v="heading">{title}</T>
        {action}
      </View>
      {children}
    </View>
  );
}

export function LinkText({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="link" hitSlop={10} style={({ focused }: any) => [focused && webFocus]}>
      {({ hovered }: any) => (
        <T v="smallStrong" color={colors.beet} style={hovered ? { textDecorationLine: 'underline' } : undefined}>
          {label}
        </T>
      )}
    </Pressable>
  );
}

// The reduced-sticker: yellow, slightly turned, only for real deals and food to use soon.
export function Sticker({ children, small, style }: { children: ReactNode; small?: boolean; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.sticker, small && styles.stickerSmall, style]}>
      <T v={small ? 'tiny' : 'smallStrong'} color={colors.stickerInk} tabular>
        {children}
      </T>
    </View>
  );
}

export function Meter({ value, max, label }: { value: number; max: number; label: string }) {
  const pct = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  const over = value > max;
  return (
    <View accessibilityRole="progressbar" accessibilityLabel={label} accessibilityValue={{ min: 0, max, now: Math.min(value, max) }} style={styles.meterTrack}>
      <View style={[styles.meterFill, { width: `${pct * 100}%`, backgroundColor: over ? colors.beet : colors.ink }]} />
    </View>
  );
}

export function Notice({ tone = 'info', children, style }: { tone?: 'info' | 'warn' | 'error'; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const bg = tone === 'error' ? colors.beetWash : tone === 'warn' ? colors.stickerWash : colors.sunk;
  const fg = tone === 'error' ? colors.beetDeep : tone === 'warn' ? colors.stickerInk : colors.ink;
  return (
    <View style={[{ backgroundColor: bg, borderRadius: radius.md, paddingVertical: space.md, paddingHorizontal: space.lg }, style]} role={tone === 'error' ? 'alert' : undefined}>
      {typeof children === 'string' ? (
        <T v="small" color={fg}>
          {children}
        </T>
      ) : (
        children
      )}
    </View>
  );
}

export function Chip({ label, selected, onPress, style }: { label: string; selected?: boolean; onPress?: () => void; style?: StyleProp<ViewStyle> }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: Boolean(selected) }}
      style={({ hovered, focused }: any) => [
        styles.chip,
        selected ? { backgroundColor: colors.ink, borderColor: colors.ink } : hovered ? { borderColor: colors.inkFaint } : null,
        focused && webFocus,
        style,
      ]}>
      <T v="smallStrong" color={selected ? '#fff' : colors.ink}>
        {selected ? '✓ ' : ''}
        {label}
      </T>
    </Pressable>
  );
}

export function Segmented<K extends string>({ options, value, onChange, label }: { options: { key: K; label: string }[]; value: K; onChange: (k: K) => void; label: string }) {
  return (
    <View style={styles.segment} role="radiogroup" aria-label={label}>
      {options.map((o) => {
        const on = o.key === value;
        return (
          <Pressable
            key={o.key}
            onPress={() => onChange(o.key)}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            style={({ focused }: any) => [styles.segmentItem, on && styles.segmentOn, focused && webFocus]}>
            <T v="smallStrong" color={on ? colors.ink : colors.inkSoft}>
              {o.label}
            </T>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Stepper({ value, onChange, min, max, label, format }: { value: number; onChange: (n: number) => void; min: number; max: number; label: string; format?: (n: number) => string }) {
  const btn = (txt: string, next: number, a11y: string) => (
    <Pressable
      onPress={() => onChange(Math.min(max, Math.max(min, next)))}
      disabled={next < min || next > max}
      accessibilityRole="button"
      accessibilityLabel={a11y}
      style={({ hovered, focused }: any) => [styles.stepBtn, hovered && { backgroundColor: colors.sunk }, (next < min || next > max) && { opacity: 0.35 }, focused && webFocus]}>
      <T v="heading">{txt}</T>
    </Pressable>
  );
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }} aria-label={label}>
      {btn('−', value - 1, `Fewer ${label}`)}
      <T v="heading" tabular style={{ minWidth: 28, textAlign: 'center' }}>
        {format ? format(value) : value}
      </T>
      {btn('+', value + 1, `More ${label}`)}
    </View>
  );
}

export function Loading({ label = 'Loading' }: { label?: string }) {
  return (
    <View style={{ paddingVertical: space.huge, alignItems: 'center' }} accessibilityLabel={label}>
      <ActivityIndicator color={colors.beet} />
    </View>
  );
}

export function Empty({ title, body, action }: { title: string; body?: string; action?: ReactNode }) {
  return (
    <View style={{ paddingVertical: space.xl }}>
      <T v="bodyStrong">{title}</T>
      {body ? (
        <T v="body" color={colors.inkSoft} style={{ marginTop: space.xs, maxWidth: 460 }}>
          {body}
        </T>
      ) : null}
      {action ? <View style={{ marginTop: space.lg, alignItems: 'flex-start' }}>{action}</View> : null}
    </View>
  );
}

export function Divider({ style }: { style?: StyleProp<ViewStyle> }) {
  return <View style={[{ height: StyleSheet.hairlineWidth, backgroundColor: colors.line }, style]} />;
}

export const styles = StyleSheet.create({
  screenHead: { marginBottom: space.xl },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: space.xl,
    borderRadius: radius.md,
    borderWidth: 1.5,
  },
  buttonSmall: { minHeight: 36, paddingHorizontal: space.md, borderRadius: radius.sm },
  fieldBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.line,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    minHeight: 48,
  },
  fieldInput: { flex: 1, fontFamily: font.regular, fontSize: 16, color: colors.ink, paddingVertical: 12 },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, padding: space.lg, overflow: 'hidden' },
  sticker: {
    backgroundColor: colors.sticker,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 3,
    transform: [{ rotate: '-2.5deg' }],
    alignSelf: 'flex-start',
  },
  stickerSmall: { paddingHorizontal: 6, paddingVertical: 1 },
  meterTrack: { height: 10, backgroundColor: colors.sunk, borderRadius: radius.pill, overflow: 'hidden' },
  meterFill: { height: '100%', borderRadius: radius.pill },
  chip: {
    borderWidth: 1.5,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    borderRadius: radius.pill,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  segment: { flexDirection: 'row', backgroundColor: colors.sunk, borderRadius: radius.md, padding: 3, alignSelf: 'flex-start' },
  segmentItem: { paddingHorizontal: space.md, paddingVertical: 7, borderRadius: radius.sm },
  segmentOn: { backgroundColor: colors.surface },
  stepBtn: { width: 40, height: 40, borderRadius: radius.pill, borderWidth: 1.5, borderColor: colors.line, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
});
