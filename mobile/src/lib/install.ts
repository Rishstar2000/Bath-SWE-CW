// Installing Scran as an app (PWA). On iPhone, web push only works once Scran is on the Home
// Screen (iOS 16.4+), so the app explains how. On Android and desktop Chrome the browser offers
// an install prompt, which is kept here so a button can show it.
import { Platform } from 'react-native';

const web = () => Platform.OS === 'web' && typeof window !== 'undefined';

export function isIOS() {
  if (!web()) return false;
  const ua = navigator.userAgent;
  // iPadOS reports itself as a Mac with a touch screen.
  return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}

export function isInstalled() {
  if (!web()) return true;
  return (navigator as any).standalone === true || window.matchMedia?.('(display-mode: standalone)').matches;
}

let deferred: any = null;
const listeners = new Set<() => void>();
if (web()) {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e;
    listeners.forEach((l) => l());
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    listeners.forEach((l) => l());
  });
}

export const canPromptInstall = () => Boolean(deferred);
export function onInstallChange(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
export async function promptInstall() {
  if (!deferred) return false;
  deferred.prompt();
  const { outcome } = await deferred.userChoice;
  deferred = null;
  listeners.forEach((l) => l());
  return outcome === 'accepted';
}
