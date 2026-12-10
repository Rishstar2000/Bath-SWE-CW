import { useCallback, useState } from 'react';
import { View, useWindowDimensions } from 'react-native';
import { Redirect, Slot, useFocusEffect, usePathname } from 'expo-router';
import { useAuth } from '@/lib/auth';
import { api } from '@/lib/api';
import { BottomBar, SideRail } from '@/components/nav';
import { NearDeals } from '@/components/nearDeals';
import { colors } from '@/theme';

export default function AppLayout() {
  const { ready, user } = useAuth();
  const { width } = useWindowDimensions();
  const path = usePathname();
  const [unread, setUnread] = useState(0);

  useFocusEffect(
    useCallback(() => {
      if (!user) return;
      api<{ unread: number }>('/api/notifications')
        .then((r) => setUnread(r.unread))
        .catch(() => {});
      // path is not read here: it refetches the unread count on every navigation.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [user, path]),
  );

  if (!ready) return null;
  if (!user) return <Redirect href="/login" />;
  const wide = width >= 900;
  const bare = path === '/onboarding';
  if (bare) return <Slot />;
  return (
    <View style={{ flex: 1, flexDirection: wide ? 'row' : 'column', backgroundColor: colors.ground }}>
      {wide ? <SideRail unread={unread} name={user.name} /> : null}
      <View style={{ flex: 1 }}>
        <Slot />
      </View>
      {wide ? null : <BottomBar unread={unread} />}
      <NearDeals />
    </View>
  );
}
