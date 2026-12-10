/**
 * Which build is running, so it can be told apart on screen and in feedback reports.
 * Filled in at build time by vite.config.ts (`__APP_BUILD__`); tests get placeholders.
 */
declare const __APP_BUILD__: { version: string; id: string; builtAt: string } | undefined;

const info = typeof __APP_BUILD__ !== 'undefined' ? __APP_BUILD__ : { version: '0.0.0', id: 'test', builtAt: '' };

export const build = {
  /** The product version, e.g. "0.1.0" (package.json). */
  version: info.version,
  /** The git commit it was built from, e.g. "0e9af75" ("-dirty" with uncommitted changes). */
  id: info.id,
  /** When it was built (ISO 8601), or "" when unknown. */
  builtAt: info.builtAt,
} as const;

/** "v0.1.0 · 0e9af75": short enough to show all the time. */
export const buildLabel = `v${build.version} · ${build.id}`;

/** "Built 10 Dec 2026, 14:02", in the reader's own time zone. */
export function builtAtText(): string {
  if (!build.builtAt) return '';
  const fmt = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  return `Built ${fmt.format(new Date(build.builtAt))}`;
}
