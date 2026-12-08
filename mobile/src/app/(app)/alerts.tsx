import { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import { Button, Card, Empty, Loading, Notice, Screen, Section, T } from '@/components/ui';
import { api } from '@/lib/api';
import { useApi } from '@/lib/useApi';
import { PushState, disablePush, enablePush, pushState } from '@/lib/push';
import { IosInstallSteps } from '@/components/installCard';
import { timeAgo } from '@/lib/format';
import { colors, space } from '@/theme';

type N = { id: string; kind: string; title: string; body: string; createdAt: string; read: boolean };

const PUSH_TEXT: Record<PushState, string> = {
  on: 'On for this browser. Scran checks your pantry every morning at 7 and tells you two days before anything goes off.',
  off: 'Off. Turn them on and Scran will tell you two days before food goes off, even when the app is closed.',
  denied: 'Blocked in your browser settings. Allow notifications for this site, then come back here.',
  unsupported: Platform.OS === 'web' ? 'This browser can’t receive push notifications. On iPhone, add Scran to your home screen first.' : 'Push notifications arrive in the next version of the phone app. Alerts still appear here.',
  'needs-install': 'On iPhone, Scran can only send alerts once it is on your Home Screen:',
  unconfigured: 'Push is not set up on this server yet. Alerts still appear here every morning.',
};

export default function Alerts() {
  const { data, setData, loading, refreshing, refresh } = useApi<{ notifications: N[]; unread: number }>('/api/notifications');
  const [push, setPush] = useState<PushState | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ tone: 'info' | 'error'; text: string } | null>(null);

  useEffect(() => {
    pushState().then(setPush).catch(() => setPush('unsupported'));
  }, []);

  useEffect(() => {
    if (data?.unread) api('/api/notifications/read', { method: 'POST' }).catch(() => {});
  }, [data?.unread]);

  const run = async (tag: string, fn: () => Promise<void>) => {
    setBusy(tag);
    setMsg(null);
    try {
      await fn();
    } catch (e: any) {
      setMsg({ tone: 'error', text: e.message ?? 'That did not work' });
    } finally {
      setBusy(null);
    }
  };

  const reload = async () => setData(await api('/api/notifications'));

  return (
    <Screen title="Alerts" back refreshing={refreshing} onRefresh={refresh}>
      {msg ? <Notice tone={msg.tone} style={{ marginBottom: space.lg }}>{msg.text}</Notice> : null}
      <Card>
        <T v="bodyStrong">Notifications</T>
        <T v="small" color={colors.inkSoft} style={{ marginTop: 4 }}>
          {push ? PUSH_TEXT[push] : 'Checking…'}
        </T>
        {push === 'needs-install' ? <IosInstallSteps /> : null}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.lg }}>
          {push === 'off' || push === 'denied' ? (
            <Button label="Turn on" small onPress={() => run('push', async () => setPush(await enablePush()))} loading={busy === 'push'} />
          ) : null}
          {push === 'on' ? (
            <>
              <Button label="Send a test" small onPress={() => run('test', async () => { const r = await api<{ pushed: number }>('/api/notifications/test', { method: 'POST' }); await reload(); setMsg({ tone: 'info', text: r.pushed ? 'Sent. It should appear in a few seconds.' : 'Saved here, but the push did not go through. Try turning notifications off and on.' }); })} loading={busy === 'test'} />
              <Button label="Turn off" kind="secondary" small onPress={() => run('push', async () => setPush(await disablePush()))} loading={busy === 'push'} />
            </>
          ) : null}
          <Button
            label="Check my food now"
            kind="secondary"
            small
            loading={busy === 'check'}
            onPress={() =>
              run('check', async () => {
                const r = await api<{ created: number; pushed: number }>('/api/notifications/check', { method: 'POST' });
                await reload();
                setMsg({ tone: 'info', text: r.created ? `${r.created === 1 ? 'One new alert' : `${r.created} new alerts`}${r.pushed ? ', also sent to your devices' : ''}.` : 'Nothing new since this morning’s check.' });
              })
            }
          />
        </View>
      </Card>

      <Section title="Recent">
        {loading ? (
          <Loading />
        ) : !data?.notifications.length ? (
          <Empty title="No alerts yet" body="When food is two days from its use-by date, or something on your list is reduced at your usual shop, it shows up here." />
        ) : (
          <View>
            {data.notifications.map((n, i) => (
              <View key={n.id} style={{ paddingVertical: space.md, borderTopWidth: i ? 1 : 0, borderTopColor: colors.line, flexDirection: 'row', gap: space.md }}>
                <View style={{ width: 8, height: 8, borderRadius: 4, marginTop: 8, backgroundColor: n.read ? 'transparent' : colors.beet }} />
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.md }}>
                    <T v="bodyStrong" style={{ flex: 1 }}>
                      {n.title}
                    </T>
                    <T v="small" color={colors.inkSoft}>
                      {timeAgo(n.createdAt)}
                    </T>
                  </View>
                  <T v="small" color={colors.inkSoft}>
                    {n.body}
                  </T>
                </View>
              </View>
            ))}
          </View>
        )}
      </Section>
    </Screen>
  );
}
