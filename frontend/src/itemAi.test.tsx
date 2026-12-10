/** The sparkle button on a desk item, answered by the model on the server when signed in. */
import { ThemeProvider } from '@mui/material';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { AnalyzeItemButton } from './components/assistant/AnalyzeItemButton';
import { DataApiContext } from './hooks/dataApi';
import { WorkspaceContext } from './hooks/workspace';
import { analysisFromAnswer, modelRequest } from './lib/analyze';
import { localDataApi, type DataApi } from './lib/dataApi';
import type { DeskItem, Idea, StickyItem } from './lib/types';
import { theme } from './theme/theme';

const sticky: StickyItem = { id: 'n1', ideaId: 'i1', kind: 'sticky', text: 'Sell at farmers markets', color: 'yellow', x: 100, y: 100, z: 1, rotation: 0, createdBy: 'user' };
const idea = { id: 'i1', title: 'Jam shop', tags: [] } as unknown as Idea;

describe('turning a model answer into an analysis', () => {
  it('sends each quick action as a request, and free-form instructions as written', () => {
    expect(modelRequest({ action: 'risks' })).toMatchObject({ action: 'risks', text: expect.stringMatching(/^What are the risks/) });
    expect(modelRequest({ prompt: '  Is the price realistic?  ' })).toMatchObject({ text: 'Is the price realistic?', prompt: 'Is the price realistic?' });
  });

  it('reads "- " lines as points, and makes them to-dos for "Make to-dos"', () => {
    const answer = 'Here you go:\n- Book a stall for Saturday\n* Print a price list\n2. Bring samples\n';
    const todos = analysisFromAnswer(sticky as DeskItem, { action: 'todos' }, answer);
    expect(todos.points).toEqual(['Book a stall for Saturday', 'Print a price list', 'Bring samples']);
    expect(todos.todos).toEqual(todos.points);
    expect(todos.heading).toBe('Next steps for Sticky note: Sell at farmers markets');
    const feedback = analysisFromAnswer(sticky as DeskItem, { action: 'feedback' }, 'Clear and simple.');
    expect(feedback).toMatchObject({ points: ['Clear and simple.'], todos: [] });
  });
});

describe('the sparkle button when signed in', () => {
  function setup(askAssistant: DataApi['askAssistant']) {
    const addItem = vi.fn(async () => null);
    render(
      <ThemeProvider theme={theme}>
        <DataApiContext.Provider value={{ ...localDataApi, askAssistant }}>
          <WorkspaceContext.Provider value={{ idea, items: [sticky], addItem }}>
            <AnalyzeItemButton item={sticky} label="Sticky note: Sell at farmers markets" />
          </WorkspaceContext.Provider>
        </DataApiContext.Provider>
      </ThemeProvider>,
    );
    return { addItem };
  }

  it('asks the server about this item and shows its answer, labelled as AI', async () => {
    const user = userEvent.setup();
    const ask = vi.fn(async () => ({ text: '- Book a stall\n- Print a price list', ideaIds: [] }));
    const { addItem } = setup(ask);
    await user.click(screen.getByRole('button', { name: 'Ask the assistant about Sticky note: Sell at farmers markets' }));
    const panel = await screen.findByRole('dialog', { name: 'Ask about this item' });
    await user.click(within(panel).getByRole('button', { name: 'Make to-dos' }));

    expect(await within(panel).findByText('Book a stall')).toBeInTheDocument();
    expect(ask).toHaveBeenCalledWith(expect.stringMatching(/^Turn this item into concrete next steps/), { ideaId: 'i1', itemId: 'n1' });
    expect(within(panel).getByText(/Answered by AI/)).toBeInTheDocument();
    expect(within(panel).queryByText(/offline/i)).not.toBeInTheDocument();
    await user.click(within(panel).getByRole('button', { name: 'Add 2 to-dos' }));
    expect(addItem).toHaveBeenCalledWith(expect.objectContaining({ kind: 'todos', todos: [expect.objectContaining({ text: 'Book a stall' }), expect.objectContaining({ text: 'Print a price list' })] }), expect.anything());
  });

  it('follows free-form instructions, and shows why it could not answer', async () => {
    const user = userEvent.setup();
    const ask = vi.fn().mockRejectedValueOnce(new Error('You have asked 50 questions today, the daily limit.')).mockResolvedValueOnce({ text: '- Probably, at $6 a jar.', ideaIds: [] });
    setup(ask);
    await user.click(screen.getByRole('button', { name: /^Ask the assistant about/ }));
    const panel = await screen.findByRole('dialog');
    await user.type(within(panel).getByLabelText('Or give specific instructions'), 'Is $6 a jar realistic?{Enter}');
    expect(await within(panel).findByText(/daily limit/)).toBeInTheDocument();
    await user.click(within(panel).getByRole('button', { name: 'Retry' }));
    expect(await within(panel).findByText('Probably, at $6 a jar.')).toBeInTheDocument();
    expect(ask).toHaveBeenLastCalledWith('Is $6 a jar realistic?', { ideaId: 'i1', itemId: 'n1' });
    expect(within(panel).getByText('You asked: Is $6 a jar realistic?')).toBeInTheDocument();
  });
});
