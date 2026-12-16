/** The Project plan item, added to DeskItemKinds so the rest of the app knows about it. */
import type { DeskItemBase } from '../../lib/types';

/** One task on the plan. Dates are calendar days, YYYY-MM-DD; a task runs from its start day to its end day. */
export interface PlanTask {
  id: string;
  text: string;
  start: string;
  end: string;
  /** Percent done, 0 to 100. */
  progress: number;
  type: 'task' | 'milestone' | 'summary';
  /** The task it sits under, for subtasks. */
  parent?: string | null;
}

/** "e2s": the target starts when the source ends (and s2s, e2e, s2e likewise). */
export interface PlanLink {
  id: string;
  source: string;
  target: string;
  type: 'e2s' | 's2s' | 'e2e' | 's2e';
}

export type PlanItem = DeskItemBase & {
  kind: 'plan';
  title: string;
  tasks: PlanTask[];
  links: PlanLink[];
};

declare module '../../lib/types' {
  interface DeskItemKinds {
    plan: PlanItem;
  }
}
