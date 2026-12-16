/** Project plans: the Gantt card, its data helpers, and the full chart (stood in for here; jsdom cannot draw it). */
import { ThemeProvider } from '@mui/material';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { fromGantt, planProgress, planSpan, planText, toGantt, upcoming } from './plugins/plan/model';
import { PlanBody } from './plugins/plan/PlanBody';
import type { PlanItem, PlanTask } from './plugins/plan/types';
import { theme } from './theme/theme';

vi.mock('./plugins/plan/GanttView', () => ({
  default: ({ onChange }: { onChange: (p: unknown) => void }) => (
    <button onClick={() => onChange({ tasks: [], links: [] })}>Chart stand-in</button>
  ),
}));

const task = (over: Partial<PlanTask>): PlanTask => ({ id: 't1', text: 'Build prototype', start: '2027-01-04', end: '2027-01-15', progress: 0, type: 'task', parent: null, ...over });
const plan = (tasks: PlanTask[], over: Partial<PlanItem> = {}): PlanItem =>
  ({ id: 'p1', ideaId: 'i1', kind: 'plan', title: 'Launch', tasks, links: [], x: 0, y: 0, z: 1, rotation: 0, createdBy: 'user', ...over }) as PlanItem;

describe('plan data', () => {
  const tasks = [
    task({ id: 'a', start: '2027-01-01', end: '2027-01-10', progress: 100 }), // 10 days, done
    task({ id: 'b', text: 'Test with hikers', start: '2027-01-11', end: '2027-01-20', progress: 0 }), // 10 days
    task({ id: 'm', text: 'Go / no-go', start: '2027-01-21', end: '2027-01-21', type: 'milestone' }),
  ];

  it('knows its span, weighs progress by length, and lists what is next', () => {
    expect(planSpan(tasks)).toEqual({ start: '2027-01-01', end: '2027-01-21' });
    expect(planProgress(tasks)).toBe(48); // 10 of 21 task-days done
    expect(upcoming(tasks, '2027-01-15').map((t) => [t.id, t.overdue])).toEqual([
      ['b', false],
      ['m', false],
    ]);
    expect(upcoming(tasks, '2027-02-01')[0].overdue).toBe(true);
    expect(planText(plan(tasks))).toContain('- Test with hikers (2027-01-11 to 2027-01-20, 0%)');
  });

  it('goes to the chart and back unchanged (the chart ends a task the day after its last day)', () => {
    const item = plan(tasks, { links: [{ id: 'l1', source: 'a', target: 'b', type: 'e2s' }] });
    const g = toGantt(item);
    expect(g.tasks[0].end).toEqual(new Date(2027, 0, 11));
    expect(fromGantt(g.tasks, g.links)).toEqual({ tasks: item.tasks, links: item.links });
  });

  it('cleans what comes back from the chart so the server accepts it', () => {
    const back = fromGantt(
      [
        { id: 7 as unknown as string, text: 'x'.repeat(200), start: new Date(2027, 0, 5), end: new Date(2027, 0, 5), progress: 140.6, type: 'odd', parent: 0 },
        { id: 'b', text: 'Child', start: new Date(2027, 0, 6), end: new Date(2027, 0, 8), progress: -3, type: 'task', parent: 'ghost' },
        { id: 'bad', text: 'No start' },
      ],
      [
        { id: 'l1', source: '7', target: 'b', type: 'e2s' },
        { id: 'l2', source: 'b', target: 'b', type: 'e2s' },
        { id: 'l3', source: 'b', target: 'missing', type: 'e2s' },
      ],
    );
    expect(back.tasks).toEqual([
      { id: '7', text: 'x'.repeat(120), start: '2027-01-05', end: '2027-01-05', progress: 100, type: 'task', parent: null },
      { id: 'b', text: 'Child', start: '2027-01-06', end: '2027-01-07', progress: 0, type: 'task', parent: null },
    ]);
    expect(back.links).toEqual([{ id: 'l1', source: '7', target: 'b', type: 'e2s' }]);
  });
});

function Card({ item, onChange = () => {} }: { item: PlanItem; onChange?: (p: unknown) => void }) {
  return (
    <ThemeProvider theme={theme}>
      <PlanBody item={item} onChange={onChange} />
    </ThemeProvider>
  );
}

describe('the Project plan card', () => {
  it('shows the span, progress and next tasks, and flags overdue ones with a word', () => {
    render(<Card item={plan([task({ id: 'old', text: 'Order parts', start: '2020-01-01', end: '2020-01-05' }), task({ id: 'new', text: 'Pitch', start: '2099-03-01', end: '2099-03-02' })])} />);
    expect(screen.getByRole('progressbar', { name: 'Launch progress' })).toHaveAttribute('aria-valuetext', '0% done');
    const list = screen.getByRole('list', { name: 'Next tasks' });
    expect(within(list).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Order partsOverdue', expect.stringMatching(/^Pitch/)]);
  });

  it('opens the full chart, starting an empty plan with one task, and saves what the chart changes', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Card item={plan([])} onChange={onChange} />);
    expect(screen.getByText(/No tasks yet/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Open plan' }));
    expect(onChange).toHaveBeenCalledWith({ tasks: [expect.objectContaining({ text: 'First task', type: 'task' })], links: [] });
    const dialog = await screen.findByRole('dialog', { name: 'Launch' });
    await user.click(await within(dialog).findByRole('button', { name: 'Chart stand-in' }));
    expect(onChange).toHaveBeenLastCalledWith({ tasks: [], links: [] });
    await user.click(within(dialog).getByRole('button', { name: 'Close plan' }));
  });
});
