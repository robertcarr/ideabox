import { getKind, pasteParsers } from '../plugins/registry';
import type { DeskItemKind, NewDeskItem } from './types';

/** What a freshly added item of this kind contains (from its plugin's definition). */
export function newItemOf(kind: DeskItemKind, now = new Date()): NewDeskItem {
  const def = getKind(kind);
  if (!def.create) throw new Error(`Items of kind "${kind}" cannot be created empty.`);
  return def.create(now);
}

/** A sticky note holding pasted text. */
export function stickyFromText(text: string): NewDeskItem {
  return { kind: 'sticky', text: text.slice(0, 500), color: 'yellow' };
}

/**
 * What pasted text becomes on the desk: a Google Sheets link becomes an embed,
 * other web addresses become links, cells copied from a spreadsheet become a sheet, anything else a sticky note.
 */
export function itemFromPastedText(text: string): NewDeskItem {
  // Each kind may claim pasted text (Google Sheets links, web addresses, copied cells…),
  // highest priority first; anything unclaimed becomes a sticky note.
  for (const parser of pasteParsers()) {
    const item = parser.parse(text);
    if (item) return item;
  }
  return stickyFromText(text);
}
