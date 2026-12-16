/**
 * The plugins this build of the app ships with. To add one, import it and list it here.
 * Plugins are installed once, before the app renders (main.tsx) and before tests run.
 */
import { corePlugin } from './core';
import { prosConsPlugin } from './proscons';
import { planPlugin } from './plan';
import { sketchPlugin } from './sketch';
import { listPlugins, registerPlugin } from './registry';
import type { Plugin } from './types';

export const BUILT_IN_PLUGINS: Plugin[] = [corePlugin, prosConsPlugin, sketchPlugin, planPlugin];

export function installPlugins(plugins: Plugin[] = BUILT_IN_PLUGINS): void {
  const installed = new Set(listPlugins().map((p) => p.id));
  for (const p of plugins) if (!installed.has(p.id)) registerPlugin(p);
}
