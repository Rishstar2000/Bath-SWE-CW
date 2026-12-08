import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

const mem = new Map<string, string>();

export const storage = {
  async get(key: string): Promise<string | null> {
    if (Platform.OS === 'web') {
      try {
        return window.localStorage.getItem(key);
      } catch {
        return mem.get(key) ?? null;
      }
    }
    return SecureStore.getItemAsync(key);
  },
  async set(key: string, value: string) {
    if (Platform.OS === 'web') {
      try {
        window.localStorage.setItem(key, value);
      } catch {
        mem.set(key, value);
      }
      return;
    }
    await SecureStore.setItemAsync(key, value);
  },
  async remove(key: string) {
    if (Platform.OS === 'web') {
      try {
        window.localStorage.removeItem(key);
      } catch {
        mem.delete(key);
      }
      return;
    }
    await SecureStore.deleteItemAsync(key);
  },
  // Clear every Scran key (sign out / account deletion).
  async clearAll() {
    if (Platform.OS === 'web') {
      try {
        Object.keys(window.localStorage).filter((k) => k.startsWith('scran.')).forEach((k) => window.localStorage.removeItem(k));
      } catch {
        mem.clear();
      }
      return;
    }
    for (const k of ['scran.token', 'scran.cache.dashboard', 'scran.cache.plan', 'scran.cache.list', 'scran.cache.inventory', 'scran.cache.budget']) await SecureStore.deleteItemAsync(k).catch(() => {});
  },
};
