import { findKind } from '../plugins/registry';
import { snippet } from './text';
import type { DeskItem } from './types';

/** Accessible name for a desk item, e.g. "Sticky note: Check who already sells this". */
export function itemLabel(item: DeskItem): string {
  const def = findKind(item.kind);
  if (!def) return `Unsupported item (${item.kind})`;
  return `${def.name}: ${snippet(def.summary(item as never))}`;
}
