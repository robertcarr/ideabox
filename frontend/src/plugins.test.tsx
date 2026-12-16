/** The plugin system: the registry's rules, the built-in plugins, and a missing plugin. */
import StarIcon from '@mui/icons-material/Star';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import App from './App';
import { itemText } from './lib/assistant';
import { newItemOf } from './lib/defaults';
import { itemLabel } from './lib/labels';
import type { DeskItem } from './lib/types';
import { BUILT_IN_PLUGINS, installPlugins } from './plugins';
import { allKinds, findKind, listPlugins, PluginError, registerPlugin, resetPlugins, toolbarKinds } from './plugins/registry';
import type { KindDefinition, Plugin } from './plugins/types';

const fakeKind = (kind: string, extra: Partial<KindDefinition> = {}) =>
  ({
    kind,
    name: 'Star',
    icon: StarIcon,
    width: 200,
    summary: () => 'x',
    toText: () => 'x',
    estimateHeight: () => 100,
    layoutOrder: 1,
    Body: () => null,
    ...extra,
  }) as unknown as KindDefinition;

const plugin = (id: string, kinds: KindDefinition[]): Plugin => ({ id, name: id, version: '1.0.0', kinds });

describe('plugin registry', () => {
  afterEach(() => {
    resetPlugins();
    installPlugins();
  });

  it('installs the built-in plugins once', () => {
    installPlugins(); // again: no error, no duplicates
    expect(listPlugins().map((p) => p.id)).toEqual(BUILT_IN_PLUGINS.map((p) => p.id));
  });

  it('refuses a kind that another plugin already defines', () => {
    expect(() => registerPlugin(plugin('acme', [fakeKind('note')]))).toThrow(PluginError);
  });

  it('refuses toolbar kinds that cannot create an empty item, and badly named plugins', () => {
    expect(() => registerPlugin(plugin('acme', [fakeKind('star', { toolbar: { label: 'Add star', order: 1 } })]))).toThrow(/no create/);
    expect(() => registerPlugin(plugin('Bad Id', [fakeKind('star')]))).toThrow(/lower case/);
  });

  it('every built-in kind is fully defined, and toolbar kinds create valid items', () => {
    for (const def of allKinds()) {
      expect(def.name).toBeTruthy();
      expect(def.width).toBeGreaterThan(0);
      if (def.toolbar) expect(newItemOf(def.kind).kind).toBe(def.kind);
    }
    expect(toolbarKinds().map((k) => k.kind)).toEqual([
      'note',
      'sticky',
      'todos',
      'plan',
      'goal',
      'proscons',
      'reminder',
      'sheet',
      'sketch',
      'embed',
      'folder',
      'link',
      'collection',
    ]);
  });

  it('labels and reads items through their plugin', () => {
    const pc = { id: 'p', ideaId: 'i', x: 0, y: 0, z: 1, rotation: 0, createdBy: 'user', kind: 'proscons', title: 'Go solar?', pros: ['Free power'], cons: [''] } as DeskItem;
    expect(itemLabel(pc)).toBe('Pros and cons: Go solar?');
    expect(itemText(pc)).toBe('Go solar?\nPros: Free power\nCons: none yet');
  });

  it('copes with items whose plugin is not installed', () => {
    const orphan = { id: 'o', ideaId: 'i', x: 0, y: 0, z: 1, rotation: 0, createdBy: 'user', kind: 'gone' } as unknown as DeskItem;
    expect(findKind(orphan.kind)).toBeUndefined();
    expect(itemLabel(orphan)).toBe('Unsupported item (gone)');
    expect(itemText(orphan)).toBe('');
  });
});

describe('the example Pros & cons plugin in the app', () => {
  it('adds a pros and cons list from the toolbar and edits it', async () => {
    const user = userEvent.setup();
    render(<App />);
    const desk = await screen.findByRole('region', { name: 'Desk for Solar backpack' });
    await within(desk).findByRole('article', { name: 'Note: The pitch' });
    await user.click(screen.getByRole('button', { name: 'Add pros and cons' }));

    const card = await within(desk).findByRole('article', { name: 'Pros and cons: empty' });
    // Its name is in the title bar: click it and type.
    await user.click(within(card).getByRole('button', { name: 'Rename Pros and cons: empty' }));
    await user.type(within(card).getByRole('textbox', { name: 'Name for Pros and cons: empty' }), 'Sell online?{Enter}');
    await user.type(within(card).getByLabelText('Pro 1'), 'Reach');
    await user.click(within(card).getByRole('button', { name: 'Add con' }));
    expect(within(card).getAllByLabelText(/^Con \d$/)).toHaveLength(2);
    expect(await within(desk).findByRole('article', { name: 'Pros and cons: Sell online?' })).toBeInTheDocument();
  });
});
