/**
 * Where plugins are registered and looked up. This module imports no components, so
 * anything (lib code included) can use it without import cycles; plugins register
 * themselves once at startup (see ./index.ts).
 */
import type { DeskItem, DeskItemKind } from '../lib/types';
import type { KindDefinition, Plugin } from './types';

const plugins = new Map<string, Plugin>();
const kinds = new Map<string, KindDefinition>();

export class PluginError extends Error {}

export function registerPlugin(plugin: Plugin): void {
  if (!/^[a-z][a-z0-9._-]*$/.test(plugin.id)) throw new PluginError(`Plugin id "${plugin.id}" must be lower case letters, digits, ".", "-" or "_".`);
  if (plugins.has(plugin.id)) throw new PluginError(`Plugin "${plugin.id}" is already registered.`);
  for (const k of plugin.kinds) {
    if (kinds.has(k.kind)) throw new PluginError(`Kind "${k.kind}" from plugin "${plugin.id}" is already defined.`);
    if (k.toolbar && !k.create) throw new PluginError(`Kind "${k.kind}" is on the toolbar but has no create().`);
  }
  plugins.set(plugin.id, plugin);
  for (const k of plugin.kinds) kinds.set(k.kind, k as KindDefinition);
}

/** For tests: forget everything registered. */
export function resetPlugins(): void {
  plugins.clear();
  kinds.clear();
}

export function listPlugins(): Plugin[] {
  return [...plugins.values()];
}

/** The definition for a kind, or undefined (e.g. an item saved by a plugin that has since been removed). */
export function findKind<K extends DeskItemKind>(kind: K | string): KindDefinition<K> | undefined {
  return kinds.get(kind) as KindDefinition<K> | undefined;
}

export function getKind<K extends DeskItemKind>(kind: K): KindDefinition<K> {
  const def = findKind(kind);
  if (!def) throw new PluginError(`No plugin defines the kind "${kind}".`);
  return def;
}

export function allKinds(): KindDefinition[] {
  return [...kinds.values()];
}

/** Kinds with an "Add" button, in toolbar order. */
export function toolbarKinds(): KindDefinition[] {
  return allKinds()
    .filter((k) => k.toolbar)
    .sort((a, b) => a.toolbar!.order - b.toolbar!.order);
}

/** Kinds in tidy-layout column order. */
export function layoutKinds(): KindDefinition[] {
  return allKinds().sort((a, b) => a.layoutOrder - b.layoutOrder);
}

/** Paste parsers, highest priority first. */
export function pasteParsers(): NonNullable<KindDefinition['fromPaste']>[] {
  return allKinds()
    .flatMap((k) => (k.fromPaste ? [k.fromPaste] : []))
    .sort((a, b) => b.priority - a.priority);
}

/** Width of an item on the desk (unknown kinds get a sensible default). */
/** An item's width on the desk: the one the person resized it to, or its kind's. */
export function widthOf(item: Pick<DeskItem, 'kind'> & { width?: number }): number {
  return item.width ?? findKind(item.kind)?.width ?? 300;
}
