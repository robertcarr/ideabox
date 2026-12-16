/** A person's own quick questions on cards' AI panels, edited on a card or in Settings. */
import { ThemeProvider } from '@mui/material';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import App from './App';
import { SettingsDialog } from './components/settings/SettingsDialog';
import { DataApiContext } from './hooks/dataApi';
import { QuickQuestionsProvider } from './hooks/quickQuestions';
import { localDataApi } from './lib/dataApi';
import { assistantPromptsFor, quickQuestionsFor, type QuickQuestionSettings } from './lib/quickQuestions';
import { theme } from './theme/theme';

const labels = (s: QuickQuestionSettings, kind: string) => quickQuestionsFor(s, kind).map((b) => b.label);
const BUILT_IN = ['Give feedback', 'Expand on it', 'Find risks', 'Make to-dos'];

describe('which quick questions a card shows', () => {
  const settings: QuickQuestionSettings = {
    questions: [
      { id: 'a', label: 'Price check', prompt: 'Is the price realistic?', scope: 'all' },
      { id: 'b', label: 'Pitch it', prompt: '', scope: 'note' },
    ],
    hideBuiltIn: [],
  };

  it('adds the questions for all cards and for this kind after the built-in ones', () => {
    expect(labels(settings, 'note')).toEqual([...BUILT_IN, 'Price check', 'Pitch it']);
    expect(labels(settings, 'sticky')).toEqual([...BUILT_IN, 'Price check']);
    expect(quickQuestionsFor(settings, 'note').at(-1)!.request).toEqual({ prompt: 'Pitch it', label: 'Pitch it' }); // the label is the question
  });

  it('replaces the built-in ones where they are hidden', () => {
    expect(labels({ ...settings, hideBuiltIn: ['note'] }, 'note')).toEqual(['Price check', 'Pitch it']);
    expect(labels({ ...settings, hideBuiltIn: ['note'] }, 'sticky')).toEqual([...BUILT_IN, 'Price check']);
    expect(labels({ ...settings, hideBuiltIn: ['all'] }, 'sticky')).toEqual(['Price check']);
  });
});

async function openPanel(user: ReturnType<typeof userEvent.setup>, card: string | RegExp) {
  const desk = await screen.findByRole('region', { name: 'Desk for Solar backpack' });
  const name = typeof card === 'string' ? `Ask the assistant about ${card}` : new RegExp(`^Ask the assistant about ${card.source}`);
  await user.click(await within(desk).findByRole('button', { name }));
  return screen.findByRole('dialog', { name: 'Ask about this item' });
}

describe('editing quick questions on a card', () => {
  it('adds a question for one kind of card, asks it, and can hide the built-in ones', async () => {
    const user = userEvent.setup();
    render(<App />);
    let panel = await openPanel(user, 'Note: The pitch');
    await user.click(within(panel).getByRole('button', { name: 'Edit quick questions' }));
    await user.click(within(panel).getByRole('button', { name: 'Add a question' }));
    await user.type(within(panel).getByLabelText(/Button label/), 'Price check');
    await user.type(within(panel).getByLabelText(/Question to ask/), 'Is the price realistic?');
    await user.click(within(panel).getByRole('radio', { name: 'Only Note cards' }));
    await user.click(within(panel).getByRole('button', { name: 'Save question' }));
    expect(within(panel).getByText('Price check')).toBeInTheDocument();
    await user.click(within(panel).getByRole('checkbox', { name: /Show the built-in questions on Note cards/ }));
    await user.click(within(panel).getByRole('button', { name: 'Done' }));

    const actions = within(panel).getByRole('group', { name: 'Quick actions' });
    expect(within(actions).getAllByRole('button').map((b) => b.textContent)).toEqual(['Price check']);
    await user.click(within(actions).getByRole('button', { name: 'Price check' }));
    expect(await within(panel).findByText(/^Price check: Note: The pitch/)).toBeInTheDocument();
    expect(within(panel).getByText('You asked: Is the price realistic?')).toBeInTheDocument();
    await waitFor(async () => expect((await localDataApi.getQuickQuestions()).hideBuiltIn).toEqual(['note']));

    // Other kinds of card are unchanged.
    await user.keyboard('{Escape}');
    panel = await openPanel(user, /Sticky note: What if the panel/);
    expect(within(within(panel).getByRole('group', { name: 'Quick actions' })).getAllByRole('button').map((b) => b.textContent)).toEqual(BUILT_IN);
  });
});

describe('Settings › Quick questions', () => {
  it('adds a question for all cards, edits it and deletes it', async () => {
    const user = userEvent.setup();
    render(
      <ThemeProvider theme={theme}>
        <DataApiContext.Provider value={localDataApi}>
          <QuickQuestionsProvider>
            <SettingsDialog open onClose={() => {}} />
          </QuickQuestionsProvider>
        </DataApiContext.Provider>
      </ThemeProvider>,
    );
    const dialog = screen.getByRole('dialog', { name: 'Settings' });
    expect(within(dialog).getByRole('tab', { name: 'Quick questions' })).toHaveAttribute('aria-selected', 'true');
    await user.click(within(dialog).getByRole('button', { name: 'Add a question' }));
    await user.type(within(dialog).getByLabelText(/Button label/), 'Customer view{Enter}');
    await waitFor(async () => expect((await localDataApi.getQuickQuestions()).questions).toMatchObject([{ label: 'Customer view', prompt: '', scope: 'all' }]));

    await user.click(within(dialog).getByRole('button', { name: 'Edit Customer view' }));
    const label = within(dialog).getByLabelText(/Button label/);
    await user.clear(label);
    await user.type(label, 'Ask a customer{Enter}');
    expect(await within(dialog).findByText('Ask a customer')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Delete Ask a customer' }));
    await waitFor(async () => expect((await localDataApi.getQuickQuestions()).questions).toEqual([]));
    expect(within(dialog).queryByRole('radio')).not.toBeInTheDocument(); // "All cards" needs no choice of where
  });
});

describe('quick questions in the assistant boxes', () => {
  it('keep their own set: card settings do not change them', () => {
    const settings: QuickQuestionSettings = {
      questions: [
        { id: 'a', label: 'Price check', prompt: '', scope: 'all' },
        { id: 'd', label: 'This week', prompt: 'What should I do this week?', scope: 'desk' },
      ],
      hideBuiltIn: ['all'],
    };
    expect(assistantPromptsFor(settings, 'desk', ['Summarize this idea']).map((c) => [c.label, c.prompt])).toEqual([
      ['Summarize this idea', 'Summarize this idea'],
      ['This week', 'What should I do this week?'],
    ]);
    expect(assistantPromptsFor({ ...settings, hideBuiltIn: ['desk'] }, 'desk', ['Summarize this idea']).map((c) => c.label)).toEqual(['This week']);
    expect(assistantPromptsFor(settings, 'home', ['Which idea needs attention?']).map((c) => c.label)).toEqual(['Which idea needs attention?']);
  });

  it("adds a question to the desk assistant from the bar, in place of the built-in ones", async () => {
    const user = userEvent.setup();
    render(<App />);
    await screen.findByRole('region', { name: 'Desk for Solar backpack' });
    await user.click(screen.getByRole('button', { name: 'Edit quick questions' })); // the bar's (cards' panels are closed)
    expect(screen.getByRole('heading', { name: 'Quick questions for the Desk assistant' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Add a question' }));
    await user.type(screen.getByLabelText(/Button label/), 'Next steps{Enter}');
    await user.click(screen.getByRole('checkbox', { name: /Show the built-in questions in the desk assistant/ }));
    await user.click(screen.getByRole('button', { name: 'Done' }));

    const chips = screen.getByRole('group', { name: 'Suggested requests' });
    expect(within(chips).getAllByRole('button').map((b) => b.textContent)).toEqual(['Next steps']);
    await waitFor(async () => expect((await localDataApi.getQuickQuestions()).questions).toMatchObject([{ label: 'Next steps', scope: 'desk' }]));
  });

  it('lists the assistants in Settings', async () => {
    const user = userEvent.setup();
    render(
      <ThemeProvider theme={theme}>
        <DataApiContext.Provider value={localDataApi}>
          <QuickQuestionsProvider>
            <SettingsDialog open onClose={() => {}} />
          </QuickQuestionsProvider>
        </DataApiContext.Provider>
      </ThemeProvider>,
    );
    await user.click(screen.getByRole('combobox', { name: 'Questions for' }));
    await user.click(screen.getByRole('option', { name: 'Home assistant' }));
    expect(screen.getByRole('checkbox', { name: /Show the built-in questions in Home's assistant/ })).toBeChecked();
    expect(screen.getByText(/Which idea needs attention\?, What is due this week\?/)).toBeInTheDocument();
  });
});
