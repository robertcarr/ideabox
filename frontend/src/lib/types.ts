import type { IdeaColor, ItemAccent, StickyColor } from '../theme/tokens';

export type ID = string;

export interface Idea {
  id: ID;
  title: string;
  tags: string[];
  color: IdeaColor;
  createdAt: string;
  /** A sentence or two about the idea, shown under its title. */
  description?: string;
  /** How much this idea matters right now; unset until someone chooses. */
  priority?: Priority;
  /** When the person aims to finish it (YYYY-MM-DD); unset until chosen. */
  targetDate?: string;
}

export type Priority = 'low' | 'medium' | 'high';

/** What a person can change about an idea. `priority` or `targetDate` set to undefined clears it. */
export type IdeaPatch = Partial<Pick<Idea, 'title' | 'tags' | 'description' | 'priority' | 'targetDate'>>;

export interface Todo {
  id: ID;
  text: string;
  done: boolean;
  /** ISO date (YYYY-MM-DD), optional. */
  due?: string;
}

/** Who put an item on the desk. */
export type Author = 'user' | 'assistant';

interface ItemBase {
  id: ID;
  ideaId: ID;
  x: number;
  y: number;
  /** Stacking order; higher is on top. */
  z: number;
  /** Small tilt in degrees, for the pinned-to-a-desk look. */
  rotation: number;
  createdBy: Author;
  /**
   * True while an assistant suggestion waits for a person to keep or discard it.
   * The assistant can add anything a person can, but only as a pending item.
   */
  pending?: boolean;
  /** Why the assistant suggested it, shown on pending items. */
  reason?: string;
  /** For assistant output pinned from an item analysis: the item it is about. */
  sourceId?: ID;
  /** Set while the item is tucked into a desk folder (a collection item); it is then hidden from the desk. */
  containerId?: ID;
  /** Rolled up: shown as a slim strip with its essentials instead of its full editor. */
  collapsed?: boolean;
  /** A color the person chose to group or highlight the item (outline and top bar). */
  accent?: ItemAccent;
  /** A width the person chose by resizing, in px; without it the kind's own width is used. */
  width?: number;
  /** A name for kinds without a title of their own (sticky notes, images, reminders), set from the title bar. */
  name?: string;
}

export type NoteItem = ItemBase & { kind: 'note'; title: string; html: string };
export type StickyItem = ItemBase & { kind: 'sticky'; text: string; color: StickyColor };
export type ImageItem = ItemBase & {
  kind: 'image';
  src: string;
  alt: string;
  caption: string;
  /** Natural size, used to reserve space before the image loads. */
  naturalWidth: number;
  naturalHeight: number;
};
export type TodosItem = ItemBase & { kind: 'todos'; title: string; todos: Todo[] };
export interface GoalStep {
  id: ID;
  text: string;
  done: boolean;
}
/**
 * A goal and the steps to reach it. `done` and `total` count the steps, for anything that only needs
 * progress; goals saved before steps had names have only the counts (see goalSteps in lib/goal.ts).
 */
export type GoalItem = ItemBase & { kind: 'goal'; title: string; steps?: GoalStep[]; done: number; total: number };
export type ReminderItem = ItemBase & { kind: 'reminder'; text: string; at: string };
/** A small spreadsheet. `cells` holds what was typed; formulas start with "=". */
export type SheetItem = ItemBase & { kind: 'sheet'; title: string; cells: string[][] };
/** An embedded Google Sheet. `url` is the link the person pasted (empty until they do). */
export type EmbedItem = ItemBase & { kind: 'embed'; title: string; url: string };

/** One folder or file inside a folder item. `parentId` null means the top level. */
export interface FolderEntry {
  id: ID;
  parentId: ID | null;
  type: 'folder' | 'file';
  name: string;
  createdAt: string;
  /** Files only. */
  size?: number;
  mime?: string;
  /** Files only: where the contents are stored (IndexedDB now, S3 later). */
  blobKey?: string;
}
export type FolderItem = ItemBase & { kind: 'folder'; title: string; entries: FolderEntry[] };
/** A desk folder: an icon that holds other desk items, for tidying the desk. Not nested; stores no files. */
export type CollectionItem = ItemBase & { kind: 'collection'; title: string; open?: boolean };
/** A website. `url` is always an absolute http(s) address (empty until entered). */
export type LinkItem = ItemBase & {
  kind: 'link';
  url: string;
  title: string;
  /** The page's preview (signed in), for the address in `previewOf`. */
  summary?: string;
  /** Who wrote the summary: the AI model, or the page's own description. */
  summaryBy?: '' | 'ai' | 'page';
  /** The page's own preview picture (https). */
  image?: string;
  siteName?: string;
  previewOf?: string;
  /** Why the page could not be previewed, shown on the card. */
  previewError?: string;
};

/**
 * Every kind of desk item, by name. Plugins add their own kinds by extending this
 * interface (TypeScript declaration merging), so the core never needs editing:
 *
 *   declare module '../../lib/types' {
 *     interface DeskItemKinds { proscons: ProsConsItem }
 *   }
 */
export interface DeskItemKinds {
  note: NoteItem;
  sticky: StickyItem;
  image: ImageItem;
  todos: TodosItem;
  goal: GoalItem;
  reminder: ReminderItem;
  sheet: SheetItem;
  embed: EmbedItem;
  folder: FolderItem;
  link: LinkItem;
  collection: CollectionItem;
}

export type DeskItemKind = keyof DeskItemKinds;
export type DeskItem = DeskItemKinds[DeskItemKind];

/** Fields every desk item has, for plugins defining their own kinds. */
export type DeskItemBase = ItemBase;

/** A new item before it has an id, position or stacking order. */
export type NewDeskItem = DistributiveOmit<DeskItem, 'id' | 'ideaId' | 'z' | 'x' | 'y' | 'rotation' | 'createdBy'> &
  Partial<Pick<ItemBase, 'x' | 'y' | 'rotation' | 'createdBy'>>;

/** Fields any item may change. Kind-specific fields are checked at runtime by the item's editor. */
export type DeskItemPatch = Partial<DistributiveOmit<DeskItem, 'id' | 'ideaId' | 'kind'>>;

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

export type LoadStatus = 'loading' | 'ready' | 'error';
