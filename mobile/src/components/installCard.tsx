// "Add Scran to your Home Screen". Shown on Today until installed or dismissed, and on Alerts when
// an iPhone can't get push until Scran is installed.
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Button, Card, T } from '@/components/ui';
import { canPromptInstall, isInstalled, isIOS, onInstallChange, promptInstall } from '@/lib/install';
import { colors, space } from '@/theme';

const DISMISS_KEY = 'scran:install-dismissed';

export function IosInstallSteps() {
  return (
    <View style={{ gap: 4, marginTop: space.sm }}>
      <T v="small">1. In Safari, tap the Share button (the square with an arrow).</T>
      <T v="small">2. Tap &quot;Add to Home Screen&quot;, then &quot;Add&quot;.</T>
      <T v="small">3. Open Scran from its new icon and turn notifications on here.</T>
    </View>
  );
}

export function InstallCard({ style }: { style?: any }) {
  const [, bump] = useState(0);
  const [dismissed, setDismissed] = useState(() => {
    try {
      return localStorage.getItem(DISMISS_KEY) === '1';
    } catch {
      return false;
    }
  });
  useEffect(() => onInstallChange(() => bump((n) => n + 1)), []);
  if (dismissed || isInstalled()) return null;
  const ios = isIOS();
  if (!ios && !canPromptInstall()) return null;
  const dismiss = () => {
    try {
      localStorage.setItem(DISMISS_KEY, '1');
    } catch {}
    setDismissed(true);
  };
  return (
    <Card style={style}>
      <T v="bodyStrong">Add Scran to your {ios ? 'Home Screen' : 'phone'}</T>
      <T v="small" color={colors.inkSoft} style={{ marginTop: 2 }}>
        {ios
          ? 'It opens like an app, works offline, and it is the only way an iPhone can get Scran’s use-it-up alerts.'
          : 'It opens like an app and works offline.'}
      </T>
      {ios ? <IosInstallSteps /> : null}
      <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.md }}>
        {!ios ? <Button label="Install" small onPress={() => promptInstall()} /> : null}
        <Button label="Not now" kind="quiet" small onPress={dismiss} />
      </View>
    </Card>
  );
}
