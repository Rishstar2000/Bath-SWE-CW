import { useState } from 'react';
import { Platform, View } from 'react-native';
import { router } from 'expo-router';
import { Button, Card, Field, Notice, Screen, Section, Segmented, T } from '@/components/ui';
import { HealthFields, ProfileDraft, Toggle, WeekFields, draftFrom, draftToBody } from '@/components/profileForm';
import { HouseholdCard } from '@/components/household';
import { readSettings, saveSettings } from '@/lib/settings';
import { A11y, readA11y, saveA11y } from '@/theme';
import { api } from '@/lib/api';
import { storage } from '@/lib/storage';
import { useAuth } from '@/lib/auth';
import { colors, space } from '@/theme';

export default function Profile() {
  const { user, setUser, logOut } = useAuth();
  const [d, setD] = useState<ProfileDraft>(() => draftFrom(user));
  const [name, setName] = useState(user?.name ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<{ tone: 'info' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const set = (p: Partial<ProfileDraft>) => setD((x) => ({ ...x, ...p }));
  const [a11y] = useState<A11y>(() => readA11y());
  const [nearDeals, setNearDeals] = useState(() => readSettings().nearDeals);

  if (!user) return null;

  // Display settings apply before the first render, so a change reloads the app (web).
  const changeA11y = (next: Partial<A11y>) => {
    saveA11y({ ...a11y, ...next });
    if (Platform.OS === 'web') window.location.reload();
  };

  const changeNearDeals = async (on: boolean) => {
    if (on && Platform.OS === 'web' && 'geolocation' in navigator) {
      // Ask for location now, while the user is looking at the setting that needs it.
      const ok = await new Promise<boolean>((resolve) => navigator.geolocation.getCurrentPosition(() => resolve(true), () => resolve(false), { timeout: 10000 }));
      if (!ok) {
        setMsg({ tone: 'error', text: 'Scran needs your location for this. Allow it in your browser settings, then try again.' });
        return;
      }
      if ('Notification' in window && Notification.permission === 'default') await Notification.requestPermission().catch(() => null);
    }
    saveSettings({ nearDeals: on });
    setNearDeals(on);
  };

  const save = async () => {
    setBusy('save');
    setErrors({});
    setMsg(null);
    try {
      const { profile } = await api('/api/profile', { method: 'PUT', body: { ...draftToBody(d), name: name.trim() } });
      setUser(profile);
      setD(draftFrom(profile));
      setMsg({ tone: 'info', text: 'Saved. Make a new plan to use these settings.' });
    } catch (e: any) {
      setErrors(e.fields ?? {});
      setMsg({ tone: 'error', text: e.message });
    } finally {
      setBusy(null);
    }
  };

  const download = async () => {
    setBusy('export');
    try {
      const data = await api('/api/profile/export');
      if (Platform.OS === 'web') {
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'scran-my-data.json';
        a.click();
        URL.revokeObjectURL(a.href);
      }
      setMsg({ tone: 'info', text: 'Your data has been downloaded as scran-my-data.json.' });
    } catch (e: any) {
      setMsg({ tone: 'error', text: e.message });
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    setBusy('delete');
    try {
      await api('/api/profile', { method: 'DELETE' });
      await storage.clearAll();
      await logOut();
      router.replace('/login');
    } catch (e: any) {
      setMsg({ tone: 'error', text: e.message });
      setBusy(null);
    }
  };

  return (
    <Screen title="You" intro={user.email} back>
      {msg ? <Notice tone={msg.tone} style={{ marginBottom: space.lg }}>{msg.text}</Notice> : null}
      <Field label="First name" value={name} onChangeText={setName} />
      <Section title="Your week" style={{ marginTop: space.xl }}>
        <WeekFields d={d} set={set} errors={errors} />
      </Section>
      <Section title="Diet and allergies">
        <HealthFields d={d} set={set} error={errors.healthConsent} />
      </Section>
      <Button label="Save changes" onPress={save} loading={busy === 'save'} style={{ marginTop: space.xl, alignSelf: 'flex-start' }} />

      <Section title="Nutrition" style={{ marginTop: space.xxl }}>
        <Card onPress={() => router.push('/nutrition')} accessibilityLabel="Nutrition targets and progress">
          <T v="bodyStrong">Targets and progress</T>
          <T v="small" color={colors.inkSoft} style={{ marginTop: 2 }}>
            Set daily calories, protein and fibre, and compare this week's meals with last week's.
          </T>
        </Card>
      </Section>

      <Section title="Household">
        <HouseholdCard />
      </Section>

      <Section title="Deals near you">
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.lg }}>
          <T v="small" color={colors.inkSoft} style={{ flex: 1 }}>
            While Scran is open, tell me when I'm within 400 m of a shop with a deal on something on my list. Your location is checked on this phone and used only for that one question, never stored.
          </T>
          <Toggle value={nearDeals} onChange={changeNearDeals} label="Tell me about deals near me" />
        </View>
      </Section>

      <Section title="Display">
        <T v="bodyStrong" style={{ marginBottom: space.sm }}>
          Text size
        </T>
        <Segmented
          label="Text size"
          value={a11y.textSize}
          onChange={(k) => changeA11y({ textSize: k })}
          options={[
            { key: 'normal', label: 'Standard' },
            { key: 'large', label: 'Large' },
            { key: 'larger', label: 'Larger' },
          ]}
        />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.lg, marginTop: space.lg }}>
          <View style={{ flex: 1 }}>
            <T v="bodyStrong">High contrast</T>
            <T v="small" color={colors.inkSoft}>
              Darker text and borders on a white page.
            </T>
          </View>
          <Toggle value={a11y.highContrast} onChange={(v) => changeA11y({ highContrast: v })} label="High contrast" />
        </View>
        <T v="tiny" color={colors.inkSoft} style={{ marginTop: space.sm }}>
          Saved on this device. Scran also follows your phone's own text size.
        </T>
      </Section>

      <Section title="Your data">
        <T v="body" color={colors.inkSoft} style={{ marginBottom: space.lg }}>
          Your account is stored on servers in the UK or EU. Scran never shares your diet, allergies or location with shops or advertisers.
        </T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          <Button label="Download my data" kind="secondary" onPress={download} loading={busy === 'export'} />
          <Button label="Log out" kind="secondary" onPress={async () => { await logOut(); router.replace('/login'); }} />
        </View>
        <Card style={{ marginTop: space.xl, borderColor: confirmDelete ? colors.beet : colors.line }}>
          <T v="bodyStrong">Delete my account</T>
          <T v="small" color={colors.inkSoft} style={{ marginTop: 4 }}>
            Removes your profile, allergies, pantry, plans and spending straight away. Backups are cleared within 30 days. This can't be undone.
          </T>
          {!confirmDelete ? (
            <Button label="Delete account" kind="danger" small onPress={() => setConfirmDelete(true)} style={{ marginTop: space.lg, alignSelf: 'flex-start' }} />
          ) : (
            <View style={{ marginTop: space.lg }}>
              <Field label='Type "delete" to confirm' value={confirmText} onChangeText={setConfirmText} autoCapitalize="none" />
              <View style={{ flexDirection: 'row', gap: space.sm }}>
                <Button label="Delete everything" kind="danger" small onPress={remove} disabled={confirmText.trim().toLowerCase() !== 'delete'} loading={busy === 'delete'} />
                <Button label="Keep my account" kind="quiet" small onPress={() => { setConfirmDelete(false); setConfirmText(''); }} />
              </View>
            </View>
          )}
        </Card>
      </Section>
    </Screen>
  );
}
