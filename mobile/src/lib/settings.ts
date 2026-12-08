// Device settings that don't belong on the server.
const KEY = 'scran:settings';
type Settings = { nearDeals: boolean };

export function readSettings(): Settings {
  try {
    const v = JSON.parse((globalThis as any).localStorage?.getItem(KEY) || '{}');
    return { nearDeals: Boolean(v.nearDeals) };
  } catch {
    return { nearDeals: false };
  }
}

export function saveSettings(next: Partial<Settings>) {
  const merged = { ...readSettings(), ...next };
  try {
    (globalThis as any).localStorage?.setItem(KEY, JSON.stringify(merged));
  } catch {}
  listeners.forEach((l) => l(merged));
  return merged;
}

const listeners = new Set<(s: Settings) => void>();
export function onSettings(fn: (s: Settings) => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
