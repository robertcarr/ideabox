import { useEffect, useState } from 'react';
import { readAuthConfig } from '../lib/authConfig';

export interface FoundingSpots {
  seats: number;
  taken: number;
  left: number;
}

/**
 * How many founding spots are left, read from the server's public GET /founding (no sign-in).
 * Null while loading, without a server (local development), or if it cannot be read: the offer
 * is then shown without a count, never with a made-up one.
 */
export function useFoundingSpots(fetcher: typeof fetch = fetch): FoundingSpots | null {
  const [spots, setSpots] = useState<FoundingSpots | null>(null);
  useEffect(() => {
    const api = readAuthConfig()?.apiUrl;
    if (!api) return;
    let cancelled = false;
    fetcher(`${api}/founding`)
      .then((r) => (r.ok ? r.json() : null))
      .then((body: { founding?: FoundingSpots } | null) => {
        const f = body?.founding;
        if (!cancelled && f && Number.isFinite(f.left) && Number.isFinite(f.seats)) setSpots({ seats: f.seats, taken: f.taken, left: f.left });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [fetcher]);
  return spots;
}
