import { useEffect, useRef, useState } from 'react';
import { TextInput, View } from 'react-native';
import { Link, router } from 'expo-router';
import { AuthShell } from '@/components/authShell';
import { Button, Divider, Field, Notice, T } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { colors, space } from '@/theme';

// Demo account seeded by backend/src/db/demo-data.js, for the team to try the app.
const DEMO = { email: 'demo@scran.app', password: 'scran-demo-2026' };

export default function Login() {
  const { logIn } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<'form' | 'demo' | null>(null);
  const [slow, setSlow] = useState(false);

  // The first request after a quiet spell wakes the server, which can take ten seconds.
  useEffect(() => {
    if (!busy) return setSlow(false);
    const t = setTimeout(() => setSlow(true), 3500);
    return () => clearTimeout(t);
  }, [busy]);
  const pw = useRef<any>(null);

  const submit = async (creds = { email, password }, which: 'form' | 'demo' = 'form') => {
    setBusy(which);
    setError(null);
    setFields({});
    try {
      await logIn(creds.email.trim(), creds.password);
      router.replace('/');
    } catch (e: any) {
      setError(e.message);
      setFields(e.fields ?? {});
    } finally {
      setBusy(null);
    }
  };

  return (
    <AuthShell>
      <T v="title">Log in</T>
      <T v="body" color={colors.inkSoft} style={{ marginTop: space.xs, marginBottom: space.xl }}>
        New here?{' '}
        <Link href="/signup" style={{ color: colors.beet, fontFamily: 'AtkinsonHyperlegibleNext_700Bold' }}>
          Create an account
        </Link>
      </T>
      {error && !Object.keys(fields).length ? (
        <Notice tone="error" style={{ marginBottom: space.lg }}>
          {error}
        </Notice>
      ) : null}
      <Field
        label="Email"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        inputMode="email"
        returnKeyType="next"
        onSubmitEditing={() => pw.current?.focus()}
        error={fields.email}
      />
      <Field
        ref={pw}
        label="Password"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete="current-password"
        returnKeyType="go"
        onSubmitEditing={() => submit()}
        error={fields.password}
      />
      <Button label="Log in" onPress={() => submit()} loading={busy === 'form'} disabled={busy !== null} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, marginVertical: space.xl }}>
        <Divider style={{ flex: 1 }} />
        <T v="small" color={colors.inkSoft}>
          or
        </T>
        <Divider style={{ flex: 1 }} />
      </View>
      <Button label="Try the demo account" kind="secondary" onPress={() => submit(DEMO, 'demo')} loading={busy === 'demo'} disabled={busy !== null} />
      {slow ? (
        <View accessibilityLiveRegion="polite" style={{ marginTop: space.md }}>
          <T v="small" color={colors.inkSoft}>
            Waking the server up. The first log-in after a quiet spell takes about ten seconds.
          </T>
        </View>
      ) : null}
      <T v="small" color={colors.inkSoft} style={{ marginTop: space.md }}>
        Sam's account comes with a stocked fridge, a peanut and tree nut allergy and eight weeks of spending.
      </T>
    </AuthShell>
  );
}
