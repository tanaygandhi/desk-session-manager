import { useCallback, useEffect, useState } from "react";

import { type StationTv, fetchStationTvs } from "./api";

/**
 * The venue's linked TVs by station id, refreshed every `everyMs` (and on
 * reload()). Empty while loading or if the fetch fails: nothing TV-related shows.
 */
export function useStationTvs(everyMs = 30_000): {
  tvs: Record<string, StationTv>;
  reload: () => Promise<void>;
} {
  const [tvs, setTvs] = useState<Record<string, StationTv>>({});

  const reload = useCallback(async () => {
    const rows = await fetchStationTvs();
    setTvs(Object.fromEntries(rows.map((r) => [r.station_id, r])));
  }, []);

  useEffect(() => {
    void reload();
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") void reload();
    }, everyMs);
    return () => window.clearInterval(id);
  }, [reload, everyMs]);

  return { tvs, reload };
}
