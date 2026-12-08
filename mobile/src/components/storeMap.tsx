// Native fallback: the store list and route summary carry the page; "Open in Maps" hands off to the phone's map app.
import { View } from 'react-native';
import { T } from './ui';
import { colors, radius, space } from '@/theme';

export type MapStore = { id: string; name: string; chainName: string | null; lat: number; lng: number };

export default function StoreMap({ height }: { center: { lat: number; lng: number }; stores: MapStore[]; selectedId: string | null; route: [number, number][] | null; onSelect: (id: string) => void; height: number }) {
  return (
    <View style={{ height: Math.min(height, 80), borderRadius: radius.lg, backgroundColor: colors.sunk, alignItems: 'center', justifyContent: 'center', padding: space.md }}>
      <T v="small" color={colors.inkSoft}>
        Open a shop below to see it in your maps app.
      </T>
    </View>
  );
}
