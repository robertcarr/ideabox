/**
 * The Project plan plugin: tasks on a timeline, as a Gantt chart (SVAR React Gantt, MIT core).
 *
 * On the desk the card shows the plan's span, progress and next tasks; "Open plan" shows the full
 * chart. Plans are stored as plain tasks and links, so the AI can read them and draft new ones.
 * Backend half: backend/src/ideaboard_core/plugins/plan.py.
 */
import GanttIcon from '@mui/icons-material/ViewTimelineOutlined';
import type { KindDefinition, Plugin } from '../types';
import { planProgress, planSpan, planText } from './model';
import { PlanBody } from './PlanBody';
import './types';

const plan: KindDefinition<'plan'> = {
  kind: 'plan',
  titleField: 'title',
  name: 'Project plan',
  handleLabel: 'Project plan',
  icon: GanttIcon,
  width: 340,
  summary: (i) => i.title || `${i.tasks.length} task${i.tasks.length === 1 ? '' : 's'}`,
  toText: planText,
  essentials: (i) => {
    const span = planSpan(i.tasks);
    return span ? [`${i.tasks.length} tasks · ${planProgress(i.tasks)}% done`] : ['No tasks yet'];
  },
  // Span line, bar, up to four tasks and the button.
  estimateHeight: (i) => 60 + Math.min(4, i.tasks.length) * 26 + 70,
  layoutOrder: 45,
  Body: PlanBody,
  create: () => ({ kind: 'plan', title: '', tasks: [], links: [] }),
  toolbar: { label: 'Add project plan', order: 35 },
};

export const planPlugin: Plugin = {
  id: 'ideaboard.plan',
  name: 'Project plan',
  version: '1.0.0',
  description: 'Lay out a project on a timeline: tasks, milestones, dependencies and progress, as a Gantt chart.',
  kinds: [plan],
};
