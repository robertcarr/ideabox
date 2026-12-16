/** The desk's assistant bar folds down to a small button, and stays that way until opened. */
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import App from './App';

describe('folding the assistant bar', () => {
  it('hides the bar behind a button, remembers it, and opens it again ready to type', async () => {
    const user = userEvent.setup();
    const { unmount } = render(<App />);
    await screen.findByRole('region', { name: 'Desk for Solar backpack' });
    await user.click(screen.getByRole('button', { name: 'Hide the assistant' }));
    expect(screen.queryByLabelText('Ask the assistant')).not.toBeInTheDocument();
    const opener = screen.getByRole('button', { name: 'Ask the assistant' });
    await waitFor(() => expect(opener).toHaveFocus());
    unmount();

    render(<App />); // remembered in this browser
    await screen.findByRole('region', { name: 'Desk for Solar backpack' });
    await user.click(screen.getByRole('button', { name: 'Ask the assistant' }));
    await waitFor(() => expect(screen.getByLabelText('Ask the assistant')).toHaveFocus());
  });
});
