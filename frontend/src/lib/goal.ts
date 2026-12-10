/** A goal's steps, and the patch that keeps its step counts in step with them. */
import { newId } from './api';
import type { GoalItem, GoalStep } from './types';

/** The goal's named steps; a goal saved with only counts gets that many unnamed steps, the first `done` ticked. */
export function goalSteps(item: Pick<GoalItem, 'steps' | 'done' | 'total'>): GoalStep[] {
  if (item.steps) return item.steps;
  return Array.from({ length: Math.max(0, item.total) }, (_, n) => ({ id: `step-${n + 1}`, text: '', done: n < item.done }));
}

/** The patch for new steps: the steps, and their counts. */
export function stepsPatch(steps: GoalStep[]): Pick<GoalItem, 'steps' | 'done' | 'total'> {
  return { steps, done: steps.filter((s) => s.done).length, total: steps.length };
}

export const newStep = (): GoalStep => ({ id: newId('step'), text: '', done: false });
