/** Small text helpers shared by the core and by plugins. */

/** Plain text of a rich-text note: one line per paragraph, list item or heading. */
export function htmlToText(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return Array.from(doc.body.querySelectorAll('p, li, h1, h2, h3'))
    .filter((el) => el.querySelector('p') === null)
    .map((el) => el.textContent?.trim() ?? '')
    .filter(Boolean)
    .join('\n');
}

/** A short, single-line version of some text, for labels. */
export function snippet(text: string, max = 40): string {
  const t = text.trim().replace(/\s+/g, ' ');
  if (!t) return 'empty';
  return t.length > max ? `${t.slice(0, max)}…` : t;
}
