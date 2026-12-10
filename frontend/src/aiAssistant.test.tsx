/** The Home assistant on the AI model: asking the server, waiting for the answer, and showing it. */
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ThemeProvider } from '@mui/material';
import { HomeView } from './components/home/HomeView';
import { DataApiContext } from './hooks/dataApi';
import { localDataApi, type DataApi } from './lib/dataApi';
import { ApiRequestError, type ApiClient } from './lib/http';
import { textToBlocks } from './lib/homeAssistant';
import { ASSISTANT_POLL, createRemoteApi } from './lib/remoteApi';
import { theme } from './theme/theme';

describe('textToBlocks', () => {
  it('turns plain text into paragraphs and lists', () => {
    expect(textToBlocks('Two things are due.\n\n- Order panel\n- Sketch route\nThat is all.')).toEqual([
      { type: 'paragraph', text: 'Two things are due.' },
      { type: 'list', items: ['Order panel', 'Sketch route'] },
      { type: 'paragraph', text: 'That is all.' },
    ]);
    expect(textToBlocks('One line\nwraps on')).toEqual([{ type: 'paragraph', text: 'One line wraps on' }]);
  });
});

describe('asking the server', () => {
  const saved = { ...ASSISTANT_POLL };
  beforeEach(() => {
    ASSISTANT_POLL.intervalMs = 1;
  });
  afterEach(() => Object.assign(ASSISTANT_POLL, saved));

  const server = (statuses: object[]) => {
    const calls: string[] = [];
    const request = (async (path: string, init: RequestInit = {}) => {
      calls.push(`${init.method ?? 'GET'} ${path}`);
      return { question: { id: 'q1', ...statuses.shift() } };
    }) as ApiClient;
    return { calls, api: createRemoteApi(request) };
  };

  it('starts a question, then checks until the answer is ready', async () => {
    const { calls, api } = server([{ status: 'queued' }, { status: 'running' }, { status: 'done', answer: { text: 'Hi', ideaIds: ['i1'] } }]);
    expect(await api.askAssistant!('What next?')).toEqual({ text: 'Hi', ideaIds: ['i1'] });
    expect(calls).toEqual(['POST /assistant/questions', 'GET /assistant/questions/q1', 'GET /assistant/questions/q1']);
  });

  it('reports a failed answer, and gives up after a while', async () => {
    await expect(server([{ status: 'queued' }, { status: 'error', error: 'Try again.' }]).api.askAssistant!('x')).rejects.toThrow('Try again.');
    ASSISTANT_POLL.timeoutMs = 0;
    await expect(server([{ status: 'queued' }, { status: 'queued' }]).api.askAssistant!('x')).rejects.toThrow(/too long/);
  });
});

describe('Home with the AI assistant', () => {
  const renderHome = (askAssistant: DataApi['askAssistant'], onOpenIdea: (id: string) => void = () => {}) =>
    render(
      <ThemeProvider theme={theme}>
        <DataApiContext.Provider value={{ ...localDataApi, askAssistant }}>
          <HomeView onOpenIdea={onOpenIdea} />
        </DataApiContext.Provider>
      </ThemeProvider>,
    );

  it("shows Claude's answer as written, labelled as AI, with links to the ideas it names", async () => {
    const user = userEvent.setup();
    const opened: string[] = [];
    renderHome(async () => ({ text: 'Solar backpack is busiest.\n- Order the panel\n- Sketch the route', ideaIds: ['idea-solar'] }), (id: string) => void opened.push(id));
    const panel = await screen.findByRole('region', { name: 'Ask about your ideas' });
    await user.type(within(panel).getByLabelText('Your question'), 'What should I do next?{Enter}');

    expect(await within(panel).findByText('Solar backpack is busiest.')).toBeInTheDocument();
    expect(within(panel).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Order the panel', 'Sketch the route']);
    expect(within(panel).getByText(/Answered by AI/)).toBeInTheDocument();
    await user.click(within(panel).getByRole('button', { name: 'Open Solar backpack' }));
    expect(opened).toEqual(['idea-solar']);
  });

  it('says what it added to a desk as a suggestion, and where', async () => {
    const user = userEvent.setup();
    const opened: string[] = [];
    renderHome(
      async () => ({ text: 'I added a note with 3 competitors.', ideaIds: ['idea-solar'], suggested: [{ ideaId: 'idea-solar', itemId: 'n9', kind: 'note' }] }),
      (id: string) => void opened.push(id),
    );
    const panel = await screen.findByRole('region', { name: 'Ask about your ideas' });
    await user.type(within(panel).getByLabelText('Your question'), 'Find 3 competitors for my backpack{Enter}');
    expect(await within(panel).findByText(/Added 1 suggestion to Solar backpack\. Open the idea to keep or discard it\./)).toBeInTheDocument();
    await user.click(within(panel).getByRole('button', { name: 'Open Solar backpack' }));
    expect(opened).toEqual(['idea-solar']);
  });

  it('shows why a question was refused, such as the daily limit', async () => {
    const user = userEvent.setup();
    renderHome(async () => {
      throw new ApiRequestError(429, 'daily_limit', 'You have asked 50 questions today, the daily limit.');
    });
    const panel = await screen.findByRole('region', { name: 'Ask about your ideas' });
    await user.type(within(panel).getByLabelText('Your question'), 'Hi{Enter}');
    expect(await within(panel).findByRole('alert')).toHaveTextContent('daily limit');
  });
});
