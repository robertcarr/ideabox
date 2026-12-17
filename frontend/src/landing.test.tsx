/** The public homepage. */
import { ThemeProvider } from '@mui/material';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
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
      'Your whole idea on one desk',
      'Everything about an idea, in one place',
      'From spark to plan in three steps',
      'Simple pricing',
      'Your next big idea deserves a better home than a notes app.',
    ]);
  });

  it('shows the real app: the desk, the AI coach and a project plan, each described for screen readers', () => {
    renderAt('/welcome');
    const showcase = screen.getByRole('region', { name: 'Your whole idea on one desk' });
    const shots = within(showcase).getAllByRole('img');
    expect(shots.map((i) => i.getAttribute('src'))).toEqual(['/screens/desk.webp', '/screens/ai-panel.webp', '/screens/plan.webp']);
    for (const img of shots) {
      expect(img.getAttribute('alt')!.length).toBeGreaterThan(40);
      expect(img).toHaveAttribute('loading', 'lazy');
    }
    expect(within(showcase).getByRole('heading', { level: 3, name: 'An AI coach on every card' })).toBeInTheDocument();
    expect(within(showcase).getByRole('heading', { level: 3, name: 'Plan it on a timeline' })).toBeInTheDocument();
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
    const art = screen.getByRole('img', { name: /A desk in Floatyard with a note, sticky notes/ });
    expect(art.firstElementChild).toHaveAttribute('aria-hidden', 'true');
  });

  it('says who it is made by and for, near the top', () => {
    renderAt('/welcome');
    const hero = screen.getByRole('region', { name: /Every big idea starts on a messy desk/ });
    expect(within(hero).getByText('Built by dreamers, for dreamers.')).toBeInTheDocument();
  });

  it('shows Free and Pro with monthly or yearly prices, and the trial', async () => {
    const user = userEvent.setup();
    renderAt('/welcome');
    const pricing = screen.getByRole('region', { name: 'Simple pricing' });
    expect(screen.getByRole('link', { name: 'Pricing' })).toHaveAttribute('href', '#pricing');
    const plans = within(pricing).getAllByRole('listitem').filter((li) => li.getAttribute('aria-labelledby'));
    expect(plans.map((p) => within(p).getByRole('heading').textContent)).toEqual(['Free', 'Pro']);
    const [free, pro] = plans;
    expect(within(free).getByText('US$0')).toBeInTheDocument();
    expect(within(free).getByRole('list', { name: 'What Free includes' })).toHaveTextContent('30 AI coach questions a month (up to 5 a day)');
    expect(within(pro).getByText('7-day free trial')).toBeInTheDocument();
    expect(within(pro).getByText('US$12')).toBeInTheDocument();
    expect(within(pro).getByRole('list', { name: 'What Pro includes' })).toHaveTextContent('600 AI coach questions a month (up to 50 a day)');

    await user.click(within(pricing).getByRole('button', { name: /Yearly/ }));
    expect(within(pro).getByText('US$120')).toBeInTheDocument();
    expect(within(pro).getByText("That's US$10 a month, billed yearly.")).toBeInTheDocument();
    // Without sign-in configured, both lead into the app.
    expect(within(pricing).getAllByRole('link', { name: 'Open the app' })).toHaveLength(2);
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
