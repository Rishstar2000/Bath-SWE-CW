import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { api } from './api';

// Load a GET endpoint; reloads when the screen regains focus.
export function useApi<T>(path: string | null) {
  const [data, setData] = useState<(T & { offline?: boolean }) | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(Boolean(path));
  const [loadedPath, setLoadedPath] = useState(path);
  if (path !== loadedPath) {
    setLoadedPath(path);
    setLoading(Boolean(path));
  }
  const [refreshing, setRefreshing] = useState(false);
  const first = useRef(true);

  // Fetches and stores the result. Every state change happens after the request, so the
  // effect below only starts it (no state set synchronously inside the effect).
  const load = useCallback(
    async () => {
      if (!path) return;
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

  // First load for this path. State is set only in the callbacks, and a response for a path
  // the screen has since left is ignored.
  useEffect(() => {
    first.current = true;
    if (!path) return;
    let current = true;
    api<T>(path)
      .then((res) => {
        if (!current) return;
        setData(res);
        setError(null);
      })
      .catch((e: any) => {
        if (current) setError(e.message);
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [path]);

  useFocusEffect(
    useCallback(() => {
      if (first.current) {
        first.current = false;
        return;
      }
      load();
    }, [load]),
  );

  return {
    data,
    setData,
    error,
    loading,
    refreshing,
    reload: load,
    refresh: () => {
      setRefreshing(true);
      return load();
    },
  };
}
