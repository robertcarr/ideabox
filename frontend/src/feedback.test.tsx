/** The feedback button: a rating, what it is about, and a note, sent from any page. */
import { ThemeProvider } from '@mui/material';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import App from './App';
import { FeedbackButton } from './components/shell/FeedbackButton';
import { DataApiContext } from './hooks/dataApi';
import { localDataApi } from './lib/dataApi';
import { ApiRequestError } from './lib/http';
import { theme } from './theme/theme';

describe('feedback', () => {
  it('asks for a rating, then sends it with the topic, note and page', async () => {
    const user = userEvent.setup();
    render(<App />);
    await screen.findByRole('region', { name: 'Desk for Solar backpack' });
    await user.click(screen.getByRole('button', { name: 'Send feedback' }));
    const dialog = await screen.findByRole('dialog', { name: 'Send feedback' });

    await user.click(within(dialog).getByRole('button', { name: 'Send feedback' }));
    expect(within(dialog).getByRole('alert')).toHaveTextContent('Choose a rating');

    // A plain click: user-event's pointer moves make MUI's Rating measure a zero-width element in jsdom.
    fireEvent.click(within(dialog).getByRole('radio', { name: '4 stars, Very good' }));
    expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: "Something's missing" }));
    await user.type(within(dialog).getByLabelText('What is missing? What were you trying to do?'), 'A calendar view');
    await user.click(within(dialog).getByRole('button', { name: 'Send feedback' }));

    expect(await screen.findByRole('dialog', { name: 'Thank you!' })).toBeInTheDocument();
    const saved = JSON.parse(localStorage.getItem('ideaboard:v1:feedback')!);
    expect(saved).toEqual([expect.objectContaining({ rating: 4, kind: 'missing', message: 'A calendar view', view: 'idea' })]);

    await user.click(screen.getByRole('button', { name: 'Close' }));
    // Wait for the thank-you window to finish closing (slow under parallel test load) before opening the form again.
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: 'Send feedback' }));
    expect(await screen.findByRole('dialog', { name: 'Send feedback' })).toBeInTheDocument(); // a fresh form
  });

  it('shows why feedback could not be sent and keeps what was written', async () => {
    const user = userEvent.setup();
    const failing = {
      ...localDataApi,
      sendFeedback: async () => {
        throw new ApiRequestError(429, 'daily_limit', 'Thanks for all the feedback today! Please send more tomorrow.');
      },
    };
    render(
      <ThemeProvider theme={theme}>
        <DataApiContext.Provider value={failing}>
          <FeedbackButton view="home" />
        </DataApiContext.Provider>
      </ThemeProvider>,
    );
    await user.click(screen.getByRole('button', { name: 'Send feedback' }));
    const dialog = screen.getByRole('dialog', { name: 'Send feedback' });
    fireEvent.click(within(dialog).getByRole('radio', { name: '5 stars, Excellent' }));
    await user.type(within(dialog).getByLabelText('What should we add or improve?'), 'Dark mode');
    await user.click(within(dialog).getByRole('button', { name: 'Send feedback' }));
    expect(await within(dialog).findByText(/send more tomorrow/)).toBeInTheDocument();
    expect(within(dialog).getByLabelText('What should we add or improve?')).toHaveValue('Dark mode');
  });
});
