/** The idea's timeline: started, target date, and how close the target is. */
import { ThemeProvider } from '@mui/material';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import App from './App';
import { IdeaTimeline } from './components/IdeaTimeline';
import * as api from './lib/api';
import { daysLeftText, timeline } from './lib/timeline';
import { theme } from './theme/theme';
import { targetStatus } from './theme/tokens';

const NOW = new Date('2026-12-10T15:00:00');

describe('how close the target date is', () => {
  it('counts whole days left and the share of time used', () => {
    expect(timeline('2026-12-01T09:00:00Z', '2026-12-21', NOW)).toMatchObject({ daysLeft: 11, used: 0.45, status: 'onTrack' });
    expect(timeline('2026-11-01', '2026-12-10', NOW)).toMatchObject({ daysLeft: 0, used: 1, status: 'dueSoon' });
    expect(timeline('2026-11-01', '2026-12-07', NOW)).toMatchObject({ daysLeft: -3, used: 1, status: 'overdue' });
    expect(timeline('2026-12-10', '2026-12-10', NOW).used).toBe(1); // no time between start and target
  });

  it('warns at the same share of time for long and short plans, and always in the last days', () => {
    // A year-long plan: on track at half time, getting close at 60%, due soon at 85%.
    const year = (iso: string) => timeline('2026-01-01', '2027-01-01', new Date(`${iso}T12:00:00`)).status;
    expect(year('2026-07-01')).toBe('onTrack');
    expect(year('2026-08-10')).toBe('gettingClose');
    expect(year('2026-11-10')).toBe('dueSoon');
    // A 10-day plan: green on day 1, amber with a week left, orange with 3 days left.
    const short = (day: number) => timeline('2026-12-01', '2026-12-11', new Date(2026, 11, day, 12)).status;
    expect(short(2)).toBe('onTrack');
    expect(short(4)).toBe('gettingClose');
    expect(short(8)).toBe('dueSoon');
  });

  it('says how many days are left in words', () => {
    expect([12, 1, 0, -1, -4].map(daysLeftText)).toEqual(['12 days left', '1 day left', 'Due today', '1 day overdue', '4 days overdue']);
  });
});

function Strip({ initial }: { initial?: string }) {
  const [target, setTarget] = useState(initial);
  return (
    <ThemeProvider theme={theme}>
      <IdeaTimeline createdAt="2026-12-01T09:00:00Z" targetDate={target} onTargetChange={setTarget} now={NOW} />
    </ThemeProvider>
  );
}

describe('the timeline strip', () => {
  it('shows the start date, and asks for a target until there is one', () => {
    render(<Strip />);
    expect(screen.getByText('Started')).toBeInTheDocument();
    expect(screen.getByText(/1 Dec 2026|Dec 1, 2026/)).toBeInTheDocument();
    expect(screen.getByText('Set a target date to see how much time is left.')).toBeInTheDocument();
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
  });

  it('shows the time used, the days left and a named, colored state that changes as the date nears', () => {
    render(<Strip />);
    const input = screen.getByLabelText('Target');
    expect(input).toHaveAttribute('min', '2026-12-01');

    fireEvent.change(input, { target: { value: '2027-01-30' } });
    const bar = screen.getByRole('progressbar', { name: 'Time used toward the target date' });
    expect(bar).toHaveAttribute('aria-valuetext', '15% of the time used. 51 days left.');
    expect(screen.getByText('On track')).toHaveStyle({ color: targetStatus.onTrack.text });
    expect(screen.getByText('51 days left')).toBeInTheDocument();
    expect(input).toHaveAccessibleDescription(/On track.*51 days left/);

    fireEvent.change(input, { target: { value: '2026-12-15' } });
    expect(screen.getByText('Getting close')).toHaveStyle({ color: targetStatus.gettingClose.text });
    fireEvent.change(input, { target: { value: '2026-12-12' } });
    expect(screen.getByText('Due soon')).toBeInTheDocument();
    expect(screen.getByText('2 days left')).toBeInTheDocument();
    fireEvent.change(input, { target: { value: '2026-12-08' } });
    expect(screen.getByText('Overdue')).toHaveStyle({ color: targetStatus.overdue.text });
    expect(screen.getByText('2 days overdue')).toBeInTheDocument();
  });

  it('can clear the target date', async () => {
    const user = userEvent.setup();
    render(<Strip initial="2026-12-20" />);
    await user.click(screen.getByRole('button', { name: 'Clear the target date' }));
    expect(screen.getByLabelText('Target')).toHaveValue('');
    expect(screen.getByText('Set a target date to see how much time is left.')).toBeInTheDocument();
  });
});

describe('the timeline on an idea', () => {
  it('is at the top of each idea and keeps its target date', async () => {
    render(<App />);
    await screen.findByRole('region', { name: 'Desk for Solar backpack' });
    const target = screen.getByLabelText('Target');
    fireEvent.change(target, { target: { value: '2099-06-30' } });
    expect(await screen.findByText('On track')).toBeInTheDocument();
    await waitFor(async () => expect((await api.listIdeas()).find((i) => i.id === 'idea-solar')?.targetDate).toBe('2099-06-30'));
    expect(screen.getByText('Started')).toBeInTheDocument();
  });
});
