import { findKind } from '../plugins/registry';
import { snippet } from './text';
import type { DeskItem, DeskItemPatch } from './types';

/** Accessible name for a desk item, e.g. "Sticky note: Check who already sells this". A name the person gave wins. */
export function itemLabel(item: DeskItem): string {
  const def = findKind(item.kind);
  if (!def) return `Unsupported item (${item.kind})`;
  return `${def.name}: ${snippet(itemName(item) || def.summary(item as never))}`;
}

/** The item's name: its title for kinds that have one, otherwise the name given in its title bar ('' if none). */
export function itemName(item: DeskItem): string {
  const field = findKind(item.kind)?.titleField;
  const value = field ? (item as unknown as Record<string, unknown>)[field] : item.name;
  return typeof value === 'string' ? value.trim() : '';
}

/** The change that renames an item; an empty name clears it. */
export function renamePatch(item: DeskItem, name: string): DeskItemPatch {
  const field = findKind(item.kind)?.titleField;
  const value = name.trim().slice(0, MAX_ITEM_NAME);
  return (field ? { [field]: value } : { name: value || undefined }) as DeskItemPatch;
}

export const MAX_ITEM_NAME = 120;
