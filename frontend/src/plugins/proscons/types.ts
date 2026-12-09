/** The Pros & cons item, added to DeskItemKinds so the rest of the app knows about it. */
import type { DeskItemBase } from '../../lib/types';

export type ProsConsItem = DeskItemBase & { kind: 'proscons'; title: string; pros: string[]; cons: string[] };

declare module '../../lib/types' {
  interface DeskItemKinds {
    proscons: ProsConsItem;
  }
}
