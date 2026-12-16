/**
 * Website links on the desk.
 *
 * Only http and https addresses are accepted, so a link can never run script
 * (no javascript: or data: URLs).
 *
 * Snapshots: a browser cannot screenshot another site by itself, so a service
 * has to load the page and take the picture. The prototype uses WordPress.com's
 * public mShots service, which means the addresses people add are sent to it.
 * Set VITE_LINK_SNAPSHOTS=off to keep links private (a plain card is shown).
 * Production should use our own Lambda (headless Chromium) that saves snapshots to S3.
 *
 * Signed in, a link card first reads its page on the server (POST /links/preview,
 * backend/src/ideaboard_core/web_page.py and link_preview.py): the page's own picture is
 * shown instead of the snapshot, with a short AI summary. The snapshot is the fallback.
 */

export type SnapshotProvider = 'mshots' | 'off';

export const SNAPSHOT = {
  width: 640,
  height: 400,
  /** mShots answers with a placeholder while it renders; try again this often, this many times. */
  retryMs: 4000,
  retries: 4,
} as const;

export function snapshotProvider(): SnapshotProvider {
  const v = (import.meta.env.VITE_LINK_SNAPSHOTS ?? 'mshots').toLowerCase();
  return v === 'off' ? 'off' : 'mshots';
}

/** Turns what someone typed into a safe absolute URL, or null. "example.com/x" becomes "https://example.com/x". */
export function normalizeUrl(input: string): string | null {
  const raw = input.trim();
  if (!raw || /\s/.test(raw)) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  const host = url.hostname;
  if (!(host === 'localhost' || host.includes('.'))) return null;
  return url.href;
}

/** Whether pasted text is just a web address (so it becomes a link, not a sticky). */
export function isLikelyUrl(text: string): boolean {
  const t = text.trim();
  return /^(https?:\/\/|www\.)\S+$/i.test(t) && normalizeUrl(t) !== null;
}

export function domainOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

/** Image URL for a snapshot of `url`, or null when snapshots are off. `attempt` busts caches on retries. */
export function snapshotUrl(url: string, attempt = 0, provider: SnapshotProvider = snapshotProvider()): string | null {
  if (provider === 'off') return null;
  const base = `https://s.wordpress.com/mshots/v1/${encodeURIComponent(url)}?w=${SNAPSHOT.width}&h=${SNAPSHOT.height}`;
  return attempt > 0 ? `${base}&r=${attempt}` : base;
}

/** Tracking parameters worth pointing out (utm_source, fbclid, …). */
export function trackingParams(url: string): string[] {
  try {
    return Array.from(new URL(url).searchParams.keys()).filter((k) => /^(utm_|fbclid$|gclid$|mc_eid$|igshid$)/i.test(k));
  } catch {
    return [];
  }
}
