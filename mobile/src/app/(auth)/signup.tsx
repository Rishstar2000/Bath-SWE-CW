import { useEffect, useRef, useState } from 'react';
import { TextInput } from 'react-native';
import { Link, router } from 'expo-router';
import { AuthShell } from '@/components/authShell';
import { Button, Field, Notice, T } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { api } from '@/lib/api';
import { colors, space } from '@/theme';

export default function Signup() {
  const { signUp } = useAuth();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const emailRef = useRef<any>(null);
  const pwRef = useRef<any>(null);
  const [preview, setPreview] = useState(false);

  useEffect(() => {
    api<{ persistent: boolean }>('/api/health')
      .then((h) => setPreview(!h.persistent))
      .catch(() => {});
  }, []);

  const submit = async () => {
    setBusy(true);
    setError(null);
    setFields({});
    try {
      await signUp(name.trim(), email.trim(), password);
      router.replace('/onboarding');
    } catch (e: any) {
      setError(e.message);
      setFields(e.fields ?? {});
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell>
      <T v="title">Create an account</T>
      <T v="body" color={colors.inkSoft} style={{ marginTop: space.xs, marginBottom: space.xl }}>
        Already have one?{' '}
        <Link href="/login" style={{ color: colors.beet, fontFamily: 'AtkinsonHyperlegibleNext_700Bold' }}>
          Log in
        </Link>
      </T>
      {preview ? (
        <Notice tone="warn" style={{ marginBottom: space.lg }}>
          This is a preview server. New accounts can disappear when it restarts, so use the demo account for anything you want to keep showing.
        </Notice>
      ) : null}
      {error && !Object.keys(fields).length ? (
        <Notice tone="error" style={{ marginBottom: space.lg }}>
          {error}
        </Notice>
      ) : null}
      <Field label="First name" value={name} onChangeText={setName} autoComplete="given-name" returnKeyType="next" onSubmitEditing={() => emailRef.current?.focus()} error={fields.name} />
      <Field
        ref={emailRef}
        label="Email"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        inputMode="email"
        returnKeyType="next"
        onSubmitEditing={() => pwRef.current?.focus()}
        error={fields.email}
      />
      <Field
        ref={pwRef}
        label="Password"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete="new-password"
        hint="At least 8 characters."
        returnKeyType="go"
        onSubmitEditing={submit}
        error={fields.password}
      />
      <Button label="Create account" onPress={submit} loading={busy} />
    </AuthShell>
  );
}
