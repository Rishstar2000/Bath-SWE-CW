import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { api } from './api';

// Load a GET endpoint; reloads when the screen regains focus.
export function useApi<T>(path: string | null) {
  const [data, setData] = useState<(T & { offline?: boolean }) | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(Boolean(path));
  const [refreshing, setRefreshing] = useState(false);
  const first = useRef(true);

  const load = useCallback(
    async (mode: 'initial' | 'refresh' | 'silent' = 'silent') => {
      if (!path) return;
      if (mode === 'refresh') setRefreshing(true);
      try {
        const res = await api<T>(path);
        setData(res);
        setError(null);
      } catch (e: any) {
        setError(e.message);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [path],
  );

  useEffect(() => {
    first.current = true;
    setLoading(Boolean(path));
    load('initial');
  }, [load, path]);

  useFocusEffect(
    useCallback(() => {
      if (first.current) {
        first.current = false;
        return;
      }
      load('silent');
    }, [load]),
  );

  return { data, setData, error, loading, refreshing, reload: () => load('silent'), refresh: () => load('refresh') };
}
