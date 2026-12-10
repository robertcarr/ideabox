/** Plans: the Plan & usage dialog, Home's allowance line, and the trial length on the homepage. */
import { ThemeProvider } from '@mui/material';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { HomeAssistant } from './components/home/HomeAssistant';
import { PlanDialog } from './components/shell/PlanDialog';
import { TRIAL_DAYS } from './config/plans';
import { DataApiContext } from './hooks/dataApi';
import { localDataApi, type DataApi, type PlanOverview } from './lib/dataApi';
import { theme } from './theme/theme';

const FREE = { id: 'free' as const, name: 'Free', blurb: 'A taste of the coach.', priceMonth: 0, priceYear: 0, aiPerMonth: 30, aiPerDay: 5 };
const PRO = { id: 'pro' as const, name: 'Pro', blurb: 'The coach as often as you need it.', priceMonth: 12, priceYear: 120, aiPerMonth: 600, aiPerDay: 50 };
const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();

const overview = (over: Partial<PlanOverview> = {}): PlanOverview => ({
  plan: PRO,
  onTrial: true,
  trialEndsAt: inDays(5),
  usage: { aiToday: 3, aiMonth: 12 },
  resets: { day: inDays(1), month: '2027-01-01T00:00:00Z' },
  plans: [FREE, PRO],
  ...over,
});

function withApi(ui: React.ReactNode, getPlan: DataApi['getPlan']) {
  return render(
    <ThemeProvider theme={theme}>
      <DataApiContext.Provider value={{ ...localDataApi, getPlan, askAssistant: async () => ({ text: 'Hi', ideaIds: [] }) }}>{ui}</DataApiContext.Provider>
    </ThemeProvider>,
  );
}

describe('Plan & usage', () => {
  it('shows the trial, the AI allowance used and left, and the plans with their prices', async () => {
    withApi(<PlanDialog open onClose={() => {}} />, async () => overview());
    const dialog = await screen.findByRole('dialog', { name: 'Plan & usage' });
    expect(await within(dialog).findByText(/You are trying Pro free: 5 days left/)).toBeInTheDocument();
    expect(within(dialog).getByRole('progressbar', { name: 'AI questions this month' })).toHaveAttribute('aria-valuetext', '12 of 600 used, 588 left');
    expect(within(dialog).getByRole('progressbar', { name: 'AI questions today' })).toHaveAttribute('aria-valuetext', '3 of 50 used, 47 left');
    const free = within(dialog).getByRole('region', { name: 'Free plan' });
    const pro = within(dialog).getByRole('region', { name: 'Pro plan' });
    expect(within(free).getByText('30 AI questions a month (up to 5 a day)')).toBeInTheDocument();
    expect(within(pro).getByText('US$12 a month, or US$120 a year')).toBeInTheDocument();
    expect(within(dialog).queryByText('Your plan')).not.toBeInTheDocument(); // on trial, no plan chosen yet
    expect(within(dialog).getByText(/Online payment is coming soon/)).toBeInTheDocument();
  });

  it('marks the current plan, says when the trial ended, and shows a used-up month', async () => {
    withApi(<PlanDialog open onClose={() => {}} />, async () => overview({ plan: FREE, onTrial: false, trialEndsAt: inDays(-3), usage: { aiToday: 0, aiMonth: 30 } }));
    const dialog = await screen.findByRole('dialog', { name: 'Plan & usage' });
    expect(await within(dialog).findByText(/Your free trial of Pro ended/)).toBeInTheDocument();
    expect(within(within(dialog).getByRole('region', { name: 'Free plan' })).getByText('Your plan')).toBeInTheDocument();
    expect(within(dialog).getByRole('progressbar', { name: 'AI questions this month' })).toHaveAttribute('aria-valuenow', '100');
  });

  it('offers a retry when the plan cannot load', async () => {
    const user = userEvent.setup();
    let calls = 0;
    withApi(<PlanDialog open onClose={() => {}} />, async () => {
      calls += 1;
      if (calls === 1) throw new Error('Network down');
      return overview();
    });
    await user.click(await screen.findByRole('button', { name: /try again|retry/i }));
    expect(await screen.findByText(/5 days left/)).toBeInTheDocument();
  });
});

describe('allowance on Home', () => {
  it('says how many AI questions are left this month', async () => {
    const data = { ideas: [], items: [], activity: {}, status: 'ready' } as never;
    withApi(<HomeAssistant data={data} onOpenIdea={() => {}} />, async () => overview());
    expect(await screen.findByText(/588 of 600 AI questions left this month on Pro \(free trial\)/)).toBeInTheDocument();
  });
});

describe('the trial on the homepage', () => {
  it('is a week long', () => {
    expect(TRIAL_DAYS).toBe(7);
  });
});
