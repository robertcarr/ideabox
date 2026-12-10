/** The public homepage. */
import { ThemeProvider } from '@mui/material';
import { render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthGate, AuthProvider } from './components/auth/AuthProvider';
import { theme } from './theme/theme';

function renderAt(path: string) {
  vi.stubGlobal('location', { ...window.location, pathname: path });
  return render(
    <ThemeProvider theme={theme}>
      <AuthProvider config={null}>
        <AuthGate>
          <p>The app</p>
        </AuthGate>
      </AuthProvider>
    </ThemeProvider>,
  );
}

describe('homepage', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('can be previewed at /welcome, even without sign-in configured', () => {
    renderAt('/welcome');
    expect(screen.getByRole('heading', { level: 1, name: /Every big idea starts on a messy desk/ })).toBeInTheDocument();
    expect(screen.queryByText('The app')).not.toBeInTheDocument();
  });

  it('has one h1 and a clear outline of sections', () => {
    renderAt('/welcome');
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    const h2s = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(h2s).toEqual([
      'Everything about an idea, in one place',
      'From spark to plan in three steps',
      'Your next big idea deserves a better home than a notes app.',
    ]);
  });

  it('highlights the four main features and the three steps', () => {
    renderAt('/welcome');
    for (const title of ['A desk for every idea', 'Paste anything', 'An AI that asks first', 'Better together']) {
      expect(screen.getByRole('heading', { level: 3, name: title })).toBeInTheDocument();
    }
    const steps = screen.getByRole('region', { name: 'From spark to plan in three steps' });
    expect(within(steps).getAllByRole('listitem')).toHaveLength(3);
  });

  it('describes the hero graphic in one label and hides its decorative parts', () => {
    renderAt('/welcome');
    const art = screen.getByRole('img', { name: /A desk in Ideaboard with a note, sticky notes/ });
    expect(art.firstElementChild).toHaveAttribute('aria-hidden', 'true');
  });

  it('says who it is made by and for, near the top', () => {
    renderAt('/welcome');
    const hero = screen.getByRole('region', { name: /Every big idea starts on a messy desk/ });
    expect(within(hero).getByText('Built by dreamers, for dreamers.')).toBeInTheDocument();
  });

  it('states the trial terms', () => {
    renderAt('/welcome');
    expect(screen.getAllByText('No credit card needed. Monthly or yearly plans after your trial. Cancel anytime.')).toHaveLength(2);
  });

  it('links into the app when running locally without sign-in', () => {
    renderAt('/welcome');
    for (const link of screen.getAllByRole('link', { name: 'Open the app' })) expect(link).toHaveAttribute('href', '/');
  });
});
