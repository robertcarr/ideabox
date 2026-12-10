/**
 * The plugin contract. A plugin adds kinds of desk item ("widgets"); everything the
 * app does with an item (toolbar, desk, menus, labels, tidy layout, what the AI reads,
 * pasting) asks the kind's definition, so adding a kind never means editing the core.
 *
 * Backend counterpart: backend/src/ideaboard_core/plugins (validation and AI/MCP tools).
 * See docs/PLUGINS.md.
 */
import type { SvgIconProps } from '@mui/material';
import type { ComponentType } from 'react';
import type { DeskItemKind, DeskItemKinds, DeskItemPatch, NewDeskItem } from '../lib/types';

export type ItemOf<K extends DeskItemKind> = DeskItemKinds[K];

export type OnItemChange = (patch: DeskItemPatch, options?: { debounce?: boolean }) => void;

export interface ItemBodyProps<K extends DeskItemKind> {
  item: ItemOf<K>;
  onChange: OnItemChange;
}

/** An entry in an item's ⋯ menu. */
export interface MenuAction {
  label: string;
  onSelect: () => void;
}

/** How the item's frame on the desk looks. */
export interface FrameStyle {
  /** A palette path for the background, e.g. "sticky.yellow". */
  background?: string;
  /** A bordered, rounded card (default) or a bare surface (stickies, photos). */
  card?: boolean;
  /** No background, border or shadow at all (icon-like items). */
  flat?: boolean;
  /** Overrides the kind's width, e.g. while expanded. */
  width?: number;
}

export interface KindDefinition<K extends DeskItemKind = DeskItemKind> {
  kind: K;
  /** What one of these is called, e.g. "Sticky note". Used in labels and menus. */
  name: string;
  /** Word shown on the item's handle, e.g. "To-dos". Omit for none. */
  handleLabel?: string;
  icon: ComponentType<SvgIconProps>;
  /** Width on the desk, in px (from design tokens). */
  width: number;
  /** The words that identify one item, e.g. its title; the label is "<name>: <summary>". */
  summary: (item: ItemOf<K>) => string;
  /** What the AI reads for this item. */
  toText: (item: ItemOf<K>) => string;
  /**
   * A few short facts that identify the item while it is rolled up, e.g. "2 of 3 done" or
   * "Due Fri 11 Dec". The summary is always shown too, so return only what it does not say.
   */
  essentials?: (item: ItemOf<K>, now: Date) => string[];
  /** A small picture shown while rolled up (e.g. the image itself). */
  thumbnail?: (item: ItemOf<K>) => string | undefined;
  /** False for kinds that are already compact (a closed desk folder) and never roll up. */
  collapsible?: boolean;
  /** False for kinds whose width is fixed (a desk folder's icon). Others can be resized. */
  resizable?: boolean;
  /**
   * The content field that is the item's name (e.g. "title"), shown and edited in its title bar.
   * Kinds without one get the platform `name` field instead.
   */
  titleField?: string;
  /** Rough rendered height, for tidy layouts. */
  estimateHeight: (item: ItemOf<K>) => number;
  /** Column order in tidy layouts (lower is further left). */
  layoutOrder: number;
  /** The editor shown inside the item on the desk. */
  Body: ComponentType<ItemBodyProps<K>>;
  frame?: (item: ItemOf<K>) => FrameStyle;
  /** Extra ⋯ menu entries. */
  menuActions?: (item: ItemOf<K>, update: (patch: DeskItemPatch) => void) => MenuAction[];
  /** A new, empty item. Kinds with `toolbar` must provide this. */
  create?: (now: Date) => NewDeskItem;
  /** Put an "Add" button for this kind on the desk toolbar. */
  toolbar?: { label: string; order: number };
  /** Turns pasted text into this kind of item, or null. Higher priority is tried first. */
  fromPaste?: { priority: number; parse: (text: string) => NewDeskItem | null };
}

export interface Plugin {
  /** Stable id, e.g. "core" or "acme.proscons". */
  id: string;
  name: string;
  version: string;
  description?: string;
  kinds: KindDefinition<any>[]; // eslint-disable-line @typescript-eslint/no-explicit-any
}
