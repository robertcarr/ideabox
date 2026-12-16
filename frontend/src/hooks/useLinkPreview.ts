import { useCallback, useEffect, useRef, useState } from 'react';
import type { DeskItemPatch, LinkItem } from '../lib/types';
import { useDataApi } from './dataApi';

export interface UseLinkPreview {
  /** True while the page is being read. */
  loading: boolean;
  /** False without a backend (signed out): the card keeps its plain snapshot. */
  available: boolean;
  /** Reads the page again, e.g. after it could not be read. */
  refresh: () => void;
}

/**
 * Fills in a link card from its page once per address: the page's title as the card's name (if it
 * has none yet), its picture, and a short summary. The result is saved on the item, so it is read
 * once, not on every visit; changing the address reads the new page.
 */
export function useLinkPreview(item: LinkItem, onChange: (patch: DeskItemPatch) => void): UseLinkPreview {
  const { previewLink } = useDataApi();
  const [loading, setLoading] = useState(false);
  // The address being read, so a re-render (or React's development double effect) does not read it twice.
  const reading = useRef<string | null>(null);
  const latest = useRef({ item, onChange });
  useEffect(() => {
    latest.current = { item, onChange };
  });

  const read = useCallback(
    async (url: string) => {
      if (!previewLink || reading.current === url) return;
      reading.current = url;
      setLoading(true);
      try {
        const p = await previewLink(url);
        const { item: now, onChange: save } = latest.current;
        if (now.url !== url) return; // the address changed meanwhile
        save({
          previewOf: url,
          previewError: '',
          title: now.title || p.title,
          summary: p.summary,
          summaryBy: p.summaryBy,
          image: p.image,
          siteName: p.siteName,
        });
      } catch (err) {
        const { item: now, onChange: save } = latest.current;
        if (now.url !== url) return;
        save({ previewOf: url, previewError: err instanceof Error ? err.message : 'The page could not be read.', summary: '', summaryBy: '', image: '' });
      } finally {
        if (reading.current === url) reading.current = null;
        setLoading(false);
      }
    },
    [previewLink],
  );

  useEffect(() => {
    if (item.url && item.previewOf !== item.url) void read(item.url);
  }, [item.url, item.previewOf, read]);

  const refresh = useCallback(() => {
    if (item.url) void read(item.url);
  }, [item.url, read]);

  return { loading, available: Boolean(previewLink), refresh };
}
