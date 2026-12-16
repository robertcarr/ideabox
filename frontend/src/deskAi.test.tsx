/** The desk's "Ask the assistant" bar, answered by the model on the server when signed in. */
import { ThemeProvider } from '@mui/material';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { AssistantBar } from './components/desk/AssistantBar';
import { DataApiContext } from './hooks/dataApi';
import { useAssistant } from './hooks/useAssistant';
import { localDataApi, type DataApi } from './lib/dataApi';
import type { Idea } from './lib/types';
import { theme } from './theme/theme';

const idea = { id: 'i1', title: 'Jam shop', tags: [] } as unknown as Idea;

function Bar({ fetchAdded }: { fetchAdded: (ids: string[]) => Promise<void> }) {
  const assistant = useAssistant({ idea, items: [], addSuggestions: async () => {}, applyMoves: () => {}, addTags: () => {}, fetchAdded });
  return <AssistantBar assistant={assistant} onAsk={(p) => void assistant.ask(p, { x: 0, y: 0 })} />;
}

function setup(askAssistant: DataApi['askAssistant']) {
  const fetchAdded = vi.fn(async () => {});
  render(
    <ThemeProvider theme={theme}>
      <DataApiContext.Provider value={{ ...localDataApi, askAssistant }}>
        <Bar fetchAdded={fetchAdded} />
      </DataApiContext.Provider>
    </ThemeProvider>,
  );
  return { fetchAdded };
}

describe('the desk assistant bar when signed in', () => {
  it("asks the model about this idea's desk and shows its answer", async () => {
    const user = userEvent.setup();
    const ask = vi.fn(async () => ({ text: 'Two things stand out:\n- Book a stall\n- Price the jars', ideaIds: ['i1'] }));
    const { fetchAdded } = setup(ask);
    expect(screen.getByRole('button', { name: 'What should I do next?' })).toBeInTheDocument(); // the AI's quick requests
    expect(screen.queryByRole('button', { name: 'Tidy the desk' })).not.toBeInTheDocument();

    await user.type(screen.getByLabelText('Ask the assistant'), 'What next?{Enter}');
    expect(await screen.findByText('Book a stall')).toBeInTheDocument();
    expect(screen.getByText('Two things stand out:')).toBeInTheDocument();
    expect(screen.getByText(/Answered by AI from this desk/)).toBeInTheDocument();
    expect(ask).toHaveBeenCalledWith('What next?', { ideaId: 'i1' });
    expect(fetchAdded).not.toHaveBeenCalled();
  });

  it('brings the items it suggested onto the desk and says so', async () => {
    const user = userEvent.setup();
    const ask = vi.fn(async () => ({
      text: 'I added a timeline.',
      ideaIds: ['i1'],
      suggested: [
        { ideaId: 'i1', itemId: 'new1', kind: 'note' },
        { ideaId: 'other', itemId: 'new2', kind: 'note' }, // another idea's desk is not this one
      ],
    }));
    const { fetchAdded } = setup(ask);
    await user.click(screen.getByRole('button', { name: 'Draft a timeline' }));
    expect(await screen.findByText(/Added a suggestion to this desk/)).toBeInTheDocument();
    expect(fetchAdded).toHaveBeenCalledWith(['new1']);
  });

  it('shows why it could not answer', async () => {
    const user = userEvent.setup();
    setup(vi.fn().mockRejectedValue(new Error("You have used today's 5 AI questions.")));
    await user.type(screen.getByLabelText('Ask the assistant'), 'Hi{Enter}');
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent("today's 5 AI questions"));
  });
});
