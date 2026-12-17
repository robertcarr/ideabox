/** The admin area: the overview's key numbers, the people list and its actions, and who may see it. */
import { ThemeProvider } from '@mui/material';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AdminApp } from './components/admin/AdminApp';
import { isAdminPath } from './components/admin/paths';
import { AuthContext, type AuthState } from './hooks/useAuth';
import { isAdminToken, type AdminApi, type AdminUser, type Overview } from './lib/adminApi';
import { theme } from './theme/theme';

const days = Array.from({ length: 30 }, (_, i) => {
  const d = new Date(Date.UTC(2026, 10, 18 + i)).toISOString().slice(0, 10);
  return { date: d, active: 3, logins: 2, aiCalls: 4, aiQuestions: 3, aiPreviews: 1, aiFailures: 0, inputTokens: 1000, outputTokens: 200, errors: i === 29 ? 2 : 0 };
});

const overview: Overview = {
  generatedAt: '2026-12-17T15:00:00Z',
  censusAt: '2026-12-17T15:00:00Z',
  days: 30,
  accounts: { total: 12, paid: 3, comped: 1, trial: 4, free: 2, new: 2, disabled: 0 },
  revenue: { mrr: 30, arr: 360, subscriptions: { pro_month: 2, founding_month: 1 }, pastDue: 0, currency: 'USD' },
  founding: { seats: 100, taken: 1, left: 99 },
  signups: { series: days.map((d) => ({ date: d.date, count: 1 })), total: 30, previous: 20 },
  activity: days,
  support: {
    total: 2,
    problems: 1,
    averageRating: 3.5,
    recent: [{ id: 'fb-1', userId: 'u2', rating: 2, kind: 'problem', message: 'The desk froze', createdAt: '2026-12-16T10:00:00Z' }],
  },
  content: { ideas: 9, items: 40, widgets: [{ kind: 'note', count: 25 }, { kind: 'todos', count: 15 }] },
};

const person = (over: Partial<AdminUser>): AdminUser => ({
  id: 'u1',
  username: 'u1',
  email: 'ann@example.com',
  name: 'Ann',
  picture: '',
  signedUpWith: 'Google',
  enabled: true,
  status: 'EXTERNAL_PROVIDER',
  createdAt: '2026-12-01T00:00:00Z',
  state: 'trial',
  plan: 'pro',
  planName: 'Pro trial',
  mrr: 0,
  admin: false,
  ideas: 2,
  items: 7,
  aiThisMonth: 4,
  ...over,
});

function fakeApi(): AdminApi & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    overview: vi.fn(async () => overview),
    backend: vi.fn(async () => {
      throw new Error('not used');
    }),
    routes: vi.fn(async () => ({ status: 'Complete', routes: [] })),
    users: vi.fn(async () => [person({}), person({ id: 'me', email: 'boss@example.com', name: 'Boss', admin: true, state: 'paid', planName: 'Pro', interval: 'month', mrr: 12 })]),
    feedback: vi.fn(async () => overview.support.recent),
    setAccess: vi.fn(async (id: string, enabled: boolean) => calls.push(`access ${id} ${enabled}`)),
    setAdmin: vi.fn(async (id: string, admin: boolean) => calls.push(`admin ${id} ${admin}`)),
    setPlan: vi.fn(async (id: string, plan: string | null) => calls.push(`plan ${id} ${plan}`)),
  };
}

const show = (api: AdminApi) =>
  render(
    <ThemeProvider theme={theme}>
      <AdminApp api={api} />
    </ThemeProvider>,
  );

afterEach(() => window.history.pushState({}, '', '/'));

describe('the admin area', () => {
  it('leads with sign-ups, ARR, paid vs. free, sign-ins, model use, errors and support', async () => {
    window.history.pushState({}, '', '/admin');
    show(fakeApi());
    const numbers = await screen.findByRole('region', { name: 'Key numbers' });
    expect(numbers).toHaveTextContent('Sign-ups, last 30 days30+50% on the period before');
    expect(numbers).toHaveTextContent('ARR$360$30 a month at list prices');
    expect(numbers).toHaveTextContent('3 paid30% of 10 people');
    expect(numbers).toHaveTextContent('Sign-ins, last 30 days60');
    expect(numbers).toHaveTextContent('Model calls, last 30 days12036K tokens');
    expect(numbers).toHaveTextContent('Errors, last 30 days22 today: see Backend');
    expect(numbers).toHaveTextContent('Support messages, last 30 days21 problem reports');
    expect(screen.getByRole('img', { name: /Plan mix: Paid 3 \(30%\)/ })).toBeInTheDocument();
    expect(screen.getByText('The desk froze')).toBeInTheDocument();
  });

  it('shows every chart as a table on request', async () => {
    window.history.pushState({}, '', '/admin');
    show(fakeApi());
    const card = (await screen.findByRole('heading', { name: 'Sign-ins per day' })).closest('section')!;
    await userEvent.click(within(card as HTMLElement).getByRole('button', { name: 'Table' }));
    expect(within(card as HTMLElement).getAllByRole('row')).toHaveLength(31);
  });

  it('lists people and turns off sign-in after a confirmation, but never for yourself', async () => {
    window.history.pushState({}, '', '/admin/people');
    const api = fakeApi();
    const auth = { status: 'signedIn', user: { id: 'me', name: 'Boss', email: 'boss@example.com', isAdmin: true } } as AuthState;
    render(
      <ThemeProvider theme={theme}>
        <AuthContext.Provider value={auth}>
          <AdminApp api={api} />
        </AuthContext.Provider>
      </ThemeProvider>,
    );
    const table = await screen.findByRole('table', { name: 'People' });
    expect(within(table).getByText('ann@example.com · Google')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Actions for Boss' }));
    expect(screen.getByRole('menuitem', { name: 'Turn off sign-in' })).toHaveAttribute('aria-disabled', 'true');
    await userEvent.keyboard('{Escape}');

    await userEvent.click(screen.getByRole('button', { name: 'Actions for Ann' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Turn off sign-in' }));
    const dialog = screen.getByRole('dialog', { name: 'Turn off sign-in' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Turn off' }));
    await waitFor(() => expect(api.calls).toEqual(['access u1 false']));
  });

  it('filters people by plan', async () => {
    window.history.pushState({}, '', '/admin/people');
    show(fakeApi());
    await screen.findByRole('table', { name: 'People' });
    await userEvent.click(screen.getByRole('button', { name: 'Paid (1)' }));
    expect(screen.queryByText('ann@example.com · Google')).not.toBeInTheDocument();
    expect(screen.getByText('boss@example.com · Google')).toBeInTheDocument();
  });
});

describe('who sees the admin area', () => {
  const token = (claims: object) => `x.${btoa(JSON.stringify(claims)).replace(/=+$/, '')}.y`;

  it('reads the admin group from the access token', () => {
    expect(isAdminToken(token({ 'cognito:groups': ['platform-admins'] }))).toBe(true);
    expect(isAdminToken(token({ 'cognito:groups': ['others'] }))).toBe(false);
    expect(isAdminToken(token({}))).toBe(false);
    expect(isAdminToken('garbage')).toBe(false);
    expect(isAdminToken(null)).toBe(false);
  });

  it('is served at /admin and its tabs only', () => {
    expect(isAdminPath('/admin')).toBe(true);
    expect(isAdminPath('/admin/people')).toBe(true);
    expect(isAdminPath('/administer')).toBe(false);
    expect(isAdminPath('/')).toBe(false);
  });

  it('tells someone outside the group that it is not for them', () => {
    window.history.pushState({}, '', '/admin');
    render(
      <ThemeProvider theme={theme}>
        <AdminApp />
      </ThemeProvider>,
    );
    expect(screen.getByText('This area is for administrators')).toBeInTheDocument();
    expect(screen.queryByRole('tab')).not.toBeInTheDocument();
  });
});
