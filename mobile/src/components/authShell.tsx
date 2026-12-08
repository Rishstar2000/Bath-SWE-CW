import { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { T } from './ui';
import { colors, space } from '@/theme';

export function AuthShell({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const wide = width >= 900;
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.ground }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, flexDirection: wide ? 'row' : 'column' }} keyboardShouldPersistTaps="handled">
        <View
          style={{
            backgroundColor: colors.ink,
            paddingTop: insets.top + (wide ? space.huge * 1.5 : space.xxl),
            paddingBottom: wide ? space.huge : space.xl,
            paddingHorizontal: wide ? space.huge : space.xl,
            width: wide ? '44%' : '100%',
            justifyContent: 'space-between',
          }}>
          <T v="display" color="#fff" style={wide ? { fontSize: 76, lineHeight: 74, letterSpacing: -3 } : { fontSize: 52, lineHeight: 52, letterSpacing: -2 }}>
            Scran
          </T>
          <View style={{ marginTop: wide ? 0 : space.lg, maxWidth: 420 }}>
            <T v={wide ? 'heading' : 'body'} color="#E6E8E3" style={wide ? { fontSize: 24, lineHeight: 31, fontFamily: 'AtkinsonHyperlegibleNext_500Medium' } : undefined}>
              A week of meals that fits your budget, uses what's in the fridge first and never includes what you're allergic to.
            </T>
            {wide ? (
              <View style={{ marginTop: space.xxl, flexDirection: 'row', alignItems: 'center', gap: space.md }}>
                <View style={{ backgroundColor: colors.sticker, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 3, transform: [{ rotate: '-3deg' }] }}>
                  <T v="bodyStrong" color={colors.stickerInk} tabular>
                    £23.40
                  </T>
                </View>
                <T v="small" color="#B9BDB7">
                  A sample week for one, cooked once and eaten twice.
                </T>
              </View>
            ) : null}
          </View>
        </View>
        <View style={{ flex: 1, justifyContent: 'center', paddingHorizontal: wide ? space.huge : space.xl, paddingVertical: space.xxl }}>
          <View style={{ width: '100%', maxWidth: 400, alignSelf: wide ? 'flex-start' : 'stretch' }}>{children}</View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
