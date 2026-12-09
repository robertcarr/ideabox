/**
 * Google Sheets embeds.
 *
 * Only links to docs.google.com spreadsheets are accepted, and the iframe URL
 * is rebuilt from the sheet id rather than used as typed, so a pasted link
 * cannot point the iframe anywhere else.
 */

export interface SheetEmbed {
  /** URL for the iframe. */
  embedUrl: string;
  /** URL to open the sheet in a new tab. */
  openUrl: string;
  /** Published-to-web sheets work without signing in; normal ones need access. */
  published: boolean;
}

const ID = /^[A-Za-z0-9_-]{20,}$/;

export function parseGoogleSheetsUrl(input: string): SheetEmbed | null {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.hostname !== 'docs.google.com') return null;

  const parts = url.pathname.split('/').filter(Boolean);
  if (parts[0] !== 'spreadsheets' || parts[1] !== 'd') return null;

  const gidMatch = /gid=(\d+)/.exec(`${url.hash}&${url.search}`);
  const gid = gidMatch ? gidMatch[1] : null;

  // Published to the web: /spreadsheets/d/e/<publishedId>/pubhtml
  if (parts[2] === 'e') {
    const id = parts[3];
    if (!id || !ID.test(id)) return null;
    const base = `https://docs.google.com/spreadsheets/d/e/${id}`;
    return {
      embedUrl: `${base}/pubhtml?widget=true&headers=false${gid ? `&gid=${gid}` : ''}`,
      openUrl: `${base}/pubhtml`,
      published: true,
    };
  }

  const id = parts[2];
  if (!id || !ID.test(id)) return null;
  const base = `https://docs.google.com/spreadsheets/d/${id}`;
  return {
    embedUrl: `${base}/edit?rm=minimal${gid ? `#gid=${gid}` : ''}`,
    openUrl: `${base}/edit${gid ? `#gid=${gid}` : ''}`,
    published: false,
  };
}
