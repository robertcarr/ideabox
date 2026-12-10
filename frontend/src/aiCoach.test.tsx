/** AI coach settings: the person's own prompt, added to every AI request. */
import { ThemeProvider } from '@mui/material';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { HomeView } from './components/home/HomeView';
import { AiCoachSettings } from './components/shell/AiCoachSettings';
import { DataApiContext } from './hooks/dataApi';
import { localDataApi } from './lib/dataApi';
import { theme } from './theme/theme';

const wrap = (ui: React.ReactNode, api = localDataApi) =>
  render(
    <ThemeProvider theme={theme}>
      <DataApiContext.Provider value={api}>{ui}</DataApiContext.Provider>
    </ThemeProvider>,
  );

describe('AI coach settings', () => {
  it('loads, edits and saves the personal prompt', async () => {
    const user = userEvent.setup();
    await localDataApi.saveAiProfile('I work evenings.');
    let open = true;
    const { rerender } = wrap(<AiCoachSettings open={open} onClose={() => (open = false)} />);
    const dialog = screen.getByRole('dialog', { name: 'AI coach settings' });
    const field = await within(dialog).findByLabelText('About you and your goals');
    expect(field).toHaveValue('I work evenings.');
    await user.type(field, ' My goal is ten customers by summer.');
    expect(within(dialog).getByText('52 / 2000 characters')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(open).toBe(false));
    expect((await localDataApi.getAiProfile()).prompt).toBe('I work evenings. My goal is ten customers by summer.');
    rerender(<></>);
  });

  it('says so when saving fails, keeping the text', async () => {
    const user = userEvent.setup();
    const failing = { ...localDataApi, saveAiProfile: async () => Promise.reject(new Error('Network down.')) };
    wrap(<AiCoachSettings open onClose={() => {}} />, failing);
    const field = await screen.findByLabelText('About you and your goals');
    await user.type(field, 'Hi');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Network down.')).toBeInTheDocument();
    expect(field).toHaveValue('Hi');
  });

  it('is offered from Home only when answers come from the AI', async () => {
    const user = userEvent.setup();
    const { unmount } = wrap(<HomeView onOpenIdea={() => {}} />);
    await screen.findByRole('region', { name: 'Ask about your ideas' });
    expect(screen.queryByRole('button', { name: 'Personalize your coach' })).not.toBeInTheDocument();
    unmount();

    wrap(<HomeView onOpenIdea={() => {}} />, { ...localDataApi, askAssistant: async () => ({ text: '', ideaIds: [] }) });
    await user.click(await screen.findByRole('button', { name: 'Personalize your coach' }));
    expect(screen.getByRole('dialog', { name: 'AI coach settings' })).toBeInTheDocument();
  });
});
