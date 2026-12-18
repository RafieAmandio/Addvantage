"use client";

import { useEffect, useRef, useState } from "react";
import { apiGet } from "@/lib/api/client";
import type { GapScannerData } from "../types";

/** `initialData` comes from the server render: shown at once, the client only polls after it. */
export function useGapData(initialData?: GapScannerData | null) {
  const [data, setData] = useState<GapScannerData | null>(initialData ?? null);
  const [loading, setLoading] = useState(!initialData);
  const skipFirst = useRef(!!initialData);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    const fetchData = async () => {
      try {
        setError(null);
        const result = await apiGet<GapScannerData>("/gap-screener/scanner");
        if (!cancelled) setData(result);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "Failed to fetch gap data");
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
  }, []);

  return { data, loading, error };
}
