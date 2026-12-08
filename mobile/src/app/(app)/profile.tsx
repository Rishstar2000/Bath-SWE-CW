import { useState } from 'react';
import { Platform, View } from 'react-native';
import { router } from 'expo-router';
import { Button, Card, Field, Notice, Screen, Section, T } from '@/components/ui';
import { HealthFields, ProfileDraft, WeekFields, draftFrom, draftToBody } from '@/components/profileForm';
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

  if (!user) return null;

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
