/**
 * The full Gantt chart for a Project plan, with SVAR React Gantt (MIT core). Loaded only when a plan
 * is opened (React.lazy), so the rest of the app does not carry the library.
 *
 * SVAR keeps its own copy of the tasks while open. After each finished change (adding, moving,
 * resizing, editing, linking or deleting) the whole plan is read back with `serialize`, cleaned by
 * fromGantt, and saved on the item; drags in progress are not saved until they end.
 */
import { ContextMenu, Editor, Gantt, Toolbar, Willow, type IApi } from '@svar-ui/react-gantt';
import '@svar-ui/react-gantt/all.css';
import { Box } from '@mui/material';
import { useEffect, useMemo, useRef, useState } from 'react';
import { fromGantt, toGantt, type GanttLink, type GanttTask } from './model';
import type { PlanItem, PlanLink, PlanTask } from './types';

const CHANGES = ['add-task', 'update-task', 'delete-task', 'move-task', 'copy-task', 'indent-task', 'add-link', 'update-link', 'delete-link'] as const;

/** Days as columns, grouped by month: a readable default for plans of weeks to a few months. */
const SCALES = [
  { unit: 'month', step: 1, format: '%F %Y' },
  { unit: 'day', step: 1, format: '%j' },
];

interface Props {
  item: PlanItem;
  onChange: (plan: { tasks: PlanTask[]; links: PlanLink[] }) => void;
}

export default function GanttView({ item, onChange }: Props) {
  const [api, setApi] = useState<IApi>();
  // The chart starts from the item once; after that SVAR holds the plan until it is closed.
  // eslint-disable-next-line react-hooks/exhaustive-deps -- deliberately read once
  const initial = useMemo(() => toGantt(item), [item.id]);
  const save = useRef(onChange);
  useEffect(() => {
    save.current = onChange;
  });
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const init = (gantt: IApi) => {
    setApi(gantt);
    const schedule = () => {
      clearTimeout(timer.current);
      // After SVAR has applied the change: read the whole plan back and save it.
      timer.current = setTimeout(() => {
        const tasks = (gantt.serialize({ data: 'tasks' }) ?? []) as Partial<GanttTask>[];
        const links = (gantt.serialize({ data: 'links' }) ?? []) as Partial<GanttLink>[];
        save.current(fromGantt(tasks, links));
      }, 250);
    };
    for (const action of CHANGES) {
      gantt.on(action, (ev: unknown) => {
        if (!(ev as { inProgress?: boolean } | undefined)?.inProgress) schedule();
      });
    }
  };

  return (
    <Willow>
      <Box
        sx={(theme) => ({
          display: 'flex',
          flexDirection: 'column',
          height: '100%',
          minHeight: 0,
          '& .wx-gantt': { flex: 1 },
          // SVAR's Willow theme in the app's colors and font (its CSS variables).
          '--wx-font-family': theme.typography.fontFamily,
          '--wx-color-primary': theme.palette.primary.main,
          '--wx-gantt-task-color': theme.palette.primary.main,
          '--wx-gantt-task-fill-color': theme.palette.primary.dark,
          '--wx-gantt-task-border-color': theme.palette.primary.dark,
          '--wx-gantt-milestone-color': theme.palette.warning.main,
          '--wx-gantt-link-color': theme.palette.text.secondary,
          '--wx-gantt-select-color': theme.palette.action.selected,
        })}
      >
        <Toolbar api={api} />
        <Box sx={{ flex: 1, minHeight: 0, position: 'relative' }}>
          <ContextMenu api={api}>
            <Gantt init={init} tasks={initial.tasks} links={initial.links} scales={SCALES} cellWidth={34} />
          </ContextMenu>
        </Box>
        {api && <Editor api={api} />}
      </Box>
    </Willow>
  );
}
