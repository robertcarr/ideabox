/** The first-visit tour: a few small notes on the demo desk, easy to skip, shown once. */
import { ThemeProvider } from '@mui/material';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import App from './App';
import { FirstRunTour } from './components/tour/FirstRunTour';
import { DataApiContext } from './hooks/dataApi';
import { TourProvider, useTour } from './hooks/tour';
import { TOUR_KEY } from './lib/api';
import { localDataApi } from './lib/dataApi';
import { theme } from './theme/theme';

const firstVisit = () => localStorage.removeItem(TOUR_KEY); // test/setup.ts marks it done for other tests

describe('the first-visit tour', () => {
  it('walks through the desk in four steps, without blocking it, and is not shown again', async () => {
    const user = userEvent.setup();
    firstVisit();
    const { unmount } = render(<App />);
    const step1 = await screen.findByRole('dialog', { name: 'Add to your desk' });
    expect(step1).toHaveTextContent('Tour · 1 of 4');
    expect(screen.getByRole('toolbar', { name: 'Add to desk' })).toHaveAttribute('data-tour-active');
    expect(screen.getByRole('button', { name: 'Next' })).toHaveFocus();

    // The desk still works while the tour shows.
    await user.click(screen.getByRole('button', { name: 'Add sticky note' }));

    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByRole('dialog', { name: 'Work with a card' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Back' }));
    expect(await screen.findByRole('dialog', { name: 'Add to your desk' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Next' }));
    await user.click(await screen.findByRole('button', { name: 'Next' }));
    expect(await screen.findByRole('dialog', { name: 'Ask about this idea' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByRole('dialog', { name: 'One tab per idea' })).toHaveTextContent('4 of 4');
    await user.click(screen.getByRole('button', { name: 'Done' }));

    await waitFor(() => expect(screen.queryByRole('dialog', { name: /Tour/ })).not.toBeInTheDocument());
    expect(screen.queryByText(/^Tour ·/)).not.toBeInTheDocument();
    expect(document.querySelector('[data-tour-active]')).toBeNull();
    await waitFor(async () => expect((await localDataApi.getTour()).done).toBe(true));
    unmount();

    render(<App />);
    await screen.findByRole('region', { name: 'Desk for Solar backpack' });
    await new Promise((r) => setTimeout(r, 300));
    expect(screen.queryByText(/^Tour ·/)).not.toBeInTheDocument();
  });

  it('is skipped with Skip tour or Escape', async () => {
    const user = userEvent.setup();
    firstVisit();
    render(<App />);
    await screen.findByRole('dialog', { name: 'Add to your desk' });
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByText(/^Tour ·/)).not.toBeInTheDocument());
    expect((await localDataApi.getTour()).done).toBe(true);
  });

  it('can be taken again on request, and passes over parts that are not on screen', async () => {
    const user = userEvent.setup();
    function TakeIt() {
      const tour = useTour();
      return (
        <>
          <button onClick={tour.start}>Take the tour</button>
          <div data-tour="idea-tabs">Tabs</div>
        </>
      );
    }
    render(
      <ThemeProvider theme={theme}>
        <DataApiContext.Provider value={localDataApi}>
          <TourProvider>
            <TakeIt />
            <FirstRunTour />
          </TourProvider>
        </DataApiContext.Provider>
      </ThemeProvider>,
    );
    await user.click(screen.getByRole('button', { name: 'Take the tour' }));
    // No desk here: the first three steps have nothing to point at, so it goes on to the tabs.
    expect(await screen.findByRole('dialog', { name: 'One tab per idea' }, { timeout: 20_000 })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Skip tour' }));
    expect(screen.queryByText(/^Tour ·/)).not.toBeInTheDocument();
  }, 30_000);
});
