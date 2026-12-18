"use client";

import { useEffect, useRef, useState } from "react";
import { apiGet } from "@/lib/api/client";

/** `initialData` comes from the server render: shown at once, the client only polls after it. */
function usePollingFetch<T>(endpoint: string, deps: unknown[] = [], initialData?: T | null) {
  const [data, setData] = useState<T | null>(initialData ?? null);
  const [loading, setLoading] = useState(!initialData);
  const skipFirst = useRef(!!initialData);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    const fetchData = async () => {
      try {
        setError(null);
        const result = await apiGet<T>(endpoint);
        if (!cancelled) setData(result);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "Failed to fetch RSI data");
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    if (skipFirst.current) skipFirst.current = false;
    else {
      setLoading(true);
      fetchData();
    }
    const id = setInterval(fetchData, 5 * 60 * 1000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [endpoint, ...deps]);

  return { data, loading, error };
}

// initialData belongs to the first interval only; switching fetches as before.
export function useRsiData(interval: string, initialData?: import("../types").RsiHeatmapData | null) {
  return usePollingFetch<import("../types").RsiHeatmapData>(
    `/rsi/heatmap?interval=${interval}`,
    [interval],
    initialData,
  );
}

export function useRsiTableData(initialData?: import("../types").RsiTableData | null) {
  return usePollingFetch<import("../types").RsiTableData>(
    `/rsi/heatmap?interval=all`,
    [],
    initialData,
  );
}
