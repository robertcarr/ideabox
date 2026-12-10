/** Goals with named steps: add a step, name it, tick it off. */
import { ThemeProvider } from '@mui/material';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { GoalBody } from './components/items/ItemBodies';
import { goalSteps, stepsPatch } from './lib/goal';
import type { DeskItemPatch, GoalItem } from './lib/types';
import { findKind } from './plugins/registry';
import { theme } from './theme/theme';

const base = { id: 'g', ideaId: 'i', x: 0, y: 0, z: 1, rotation: 0, createdBy: 'user' as const };
const goal = (over: Partial<GoalItem> = {}): GoalItem => ({ ...base, kind: 'goal', title: 'Prototype', done: 0, total: 0, steps: [], ...over });

function Harness({ initial, changes }: { initial: GoalItem; changes: DeskItemPatch[] }) {
  const [item, setItem] = useState(initial);
  return (
    <ThemeProvider theme={theme}>
      <GoalBody
        item={item}
        onChange={(patch) => {
          changes.push(patch);
          setItem((i) => ({ ...i, ...patch }) as GoalItem);
        }}
      />
    </ThemeProvider>
  );
}

describe('goal steps', () => {
  it('keeps the counts in step with the steps, and gives old goals unnamed steps', () => {
    const steps = [
      { id: 'a', text: 'Sew', done: true },
      { id: 'b', text: 'Wire', done: false },
    ];
    expect(stepsPatch(steps)).toEqual({ steps, done: 1, total: 2 });
    expect(goalSteps({ done: 2, total: 3 }).map((s) => [s.text, s.done])).toEqual([
      ['', true],
      ['', true],
      ['', false],
    ]);
  });

  it('adds a step with +, names it, and Enter adds the next one', async () => {
    const user = userEvent.setup();
    const changes: DeskItemPatch[] = [];
    render(<Harness initial={goal()} changes={changes} />);
    expect(screen.getByText('No steps yet. Add the first one.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Add step' }));
    const first = screen.getByRole('textbox', { name: 'Step 1' });
    expect(first).toHaveFocus();
    await user.type(first, 'Sew a test pocket{Enter}');
    expect(screen.getByRole('textbox', { name: 'Step 2' })).toHaveFocus();
    await user.type(screen.getByRole('textbox', { name: 'Step 2' }), 'Wire the battery');

    const steps = within(screen.getByRole('list', { name: 'Steps' })).getAllByRole('listitem');
    expect(steps).toHaveLength(2);
    expect(changes.at(-1)).toMatchObject({ total: 2, done: 0, steps: [{ text: 'Sew a test pocket' }, { text: 'Wire the battery' }] });
  });

  it('ticks steps off, shows the progress, and removes steps', async () => {
    const user = userEvent.setup();
    const changes: DeskItemPatch[] = [];
    const steps = [
      { id: 'a', text: 'Sew a pocket', done: false },
      { id: 'b', text: 'Wire it', done: false },
    ];
    render(<Harness initial={goal({ steps, total: 2 })} changes={changes} />);

    await user.click(screen.getByRole('checkbox', { name: 'Done: Sew a pocket' }));
    expect(screen.getByRole('checkbox', { name: 'Done: Sew a pocket' })).toBeChecked();
    expect(screen.getByText('1 of 2 steps done')).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Prototype progress' })).toHaveAttribute('aria-valuenow', '50');
    expect(changes.at(-1)).toMatchObject({ done: 1, total: 2 });

    await user.click(screen.getByRole('button', { name: 'Remove Wire it' }));
    expect(screen.getByText('1 of 1 steps done')).toBeInTheDocument();
    expect(changes.at(-1)).toMatchObject({ done: 1, total: 1 });
  });

  it('lets goals saved with only counts name their steps', async () => {
    const user = userEvent.setup();
    const changes: DeskItemPatch[] = [];
    render(<Harness initial={goal({ steps: undefined, done: 2, total: 3 })} changes={changes} />);
    expect(screen.getAllByRole('checkbox').map((c) => (c as HTMLInputElement).checked)).toEqual([true, true, false]);
    await user.type(screen.getByRole('textbox', { name: 'Step 3' }), 'Field test');
    expect(changes.at(-1)).toMatchObject({ done: 2, total: 3, steps: [{ done: true }, { done: true }, { text: 'Field test', done: false }] });
  });

  it('shows progress and the next step when rolled up, and what the AI reads', () => {
    const def = findKind('goal')!;
    const item = goal({
      steps: [
        { id: 'a', text: 'Sew a pocket', done: true },
        { id: 'b', text: 'Wire it', done: false },
      ],
      done: 1,
      total: 2,
    });
    expect(def.essentials!(item as never, new Date())).toEqual(['1 of 2 done (50%)', 'Next: Wire it']);
    expect(def.essentials!(goal() as never, new Date())).toEqual(['No steps yet']);
    expect(def.toText(item as never)).toBe('Prototype\n[x] Sew a pocket\n[ ] Wire it');
    expect(def.create!(new Date())).toMatchObject({ kind: 'goal', steps: [{ text: '', done: false }], done: 0, total: 1 });
  });
});
