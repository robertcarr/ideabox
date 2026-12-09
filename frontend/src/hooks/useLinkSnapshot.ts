import { useCallback, useEffect, useRef, useState } from 'react';
import { SNAPSHOT, snapshotUrl } from '../lib/links';

export type SnapshotStatus = 'loading' | 'ready' | 'unavailable';

export interface UseLinkSnapshot {
  /** Image to show, or null for the plain card. */
  src: string | null;
  status: SnapshotStatus;
  onLoad: (e: React.SyntheticEvent<HTMLImageElement>) => void;
  onError: () => void;
}

/**
 * Loads a page snapshot. The service first returns a small placeholder while it
 * renders the page, so a wrong-sized image means "try again shortly".
 */
export function useLinkSnapshot(url: string): UseLinkSnapshot {
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<SnapshotStatus>(() => (snapshotUrl(url) ? 'loading' : 'unavailable'));
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setAttempt(0);
    setStatus(snapshotUrl(url) ? 'loading' : 'unavailable');
  }, [url]);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const retryOrGiveUp = useCallback(() => {
    if (attempt >= SNAPSHOT.retries) {
      setStatus('unavailable');
      return;
    }
    timer.current = setTimeout(() => setAttempt((a) => a + 1), SNAPSHOT.retryMs);
  }, [attempt]);

  const onLoad = useCallback(
    (e: React.SyntheticEvent<HTMLImageElement>) => {
      if (e.currentTarget.naturalWidth === SNAPSHOT.width) setStatus('ready');
      else retryOrGiveUp();
    },
    [retryOrGiveUp],
  );

  const onError = useCallback(() => setStatus('unavailable'), []);

  return { src: status === 'unavailable' ? null : snapshotUrl(url, attempt), status, onLoad, onError };
}
