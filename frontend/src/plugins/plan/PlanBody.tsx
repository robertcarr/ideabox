import CloseIcon from '@mui/icons-material/Close';
import OpenIcon from '@mui/icons-material/OpenInFull';
import WarningIcon from '@mui/icons-material/WarningAmberRounded';
import { Box, Button, Dialog, DialogContent, DialogTitle, IconButton, LinearProgress, Stack, Typography } from '@mui/material';
import { lazy, Suspense, useId, useState } from 'react';
import { LoadingState } from '../../components/StateViews';
import type { ItemBodyProps } from '../types';
import { firstTask, parseDay, planProgress, planSpan, upcoming } from './model';
import './types';

// The chart library loads only when a plan is opened.
const GanttView = lazy(() => import('./GanttView'));

const dayFmt = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
const show = (day: string) => dayFmt.format(parseDay(day));

/**
 * A Project plan on the desk: its span, overall progress and the next tasks. "Open plan" shows the
 * full Gantt chart, where tasks are added, dragged, linked and edited.
 */
export function PlanBody({ item, onChange }: ItemBodyProps<'plan'>) {
  const [open, setOpen] = useState(false);
  const titleId = useId();
  const span = planSpan(item.tasks);
  const progress = planProgress(item.tasks);
  const next = upcoming(item.tasks);
  const name = item.title || 'Project plan';

  const openPlan = () => {
    // An empty plan opens with one task to drag and rename, so the chart is never blank.
    if (!item.tasks.length) onChange({ tasks: [firstTask()], links: [] });
    setOpen(true);
  };

  return (
    <Stack spacing={1.25}>
      {span ? (
        <>
          <Typography variant="body2" color="text.secondary">
            {show(span.start)} to {show(span.end)} · {item.tasks.length} task{item.tasks.length === 1 ? '' : 's'} · {progress}% done
          </Typography>
          <LinearProgress variant="determinate" value={progress} aria-label={`${name} progress`} aria-valuetext={`${progress}% done`} sx={{ height: 6, borderRadius: 3 }} />
          {next.length > 0 ? (
            <Box component="ul" aria-label="Next tasks" sx={{ listStyle: 'none', m: 0, p: 0, display: 'grid', gap: 0.75 }}>
              {next.map((t) => (
                <Stack component="li" key={t.id} direction="row" spacing={1} sx={{ alignItems: 'baseline' }}>
                  <Typography variant="body2" sx={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
                    {t.text || 'Untitled task'}
                  </Typography>
                  {t.overdue ? (
                    <Typography variant="caption" sx={{ color: 'error.main', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 0.25, whiteSpace: 'nowrap' }}>
                      <WarningIcon sx={{ fontSize: 14 }} aria-hidden="true" />
                      Overdue
                    </Typography>
                  ) : (
                    <Typography variant="caption" color="text.secondary" sx={{ whiteSpace: 'nowrap' }}>
                      {t.type === 'milestone' ? show(t.start) : `${show(t.start)} to ${show(t.end)}`}
                    </Typography>
                  )}
                </Stack>
              ))}
            </Box>
          ) : (
            <Typography variant="body2">Every task is done.</Typography>
          )}
        </>
      ) : (
        <Typography variant="body2" color="text.secondary">
          No tasks yet. Open the plan to lay out the steps on a timeline.
        </Typography>
      )}
      <Box>
        <Button size="small" variant="outlined" startIcon={<OpenIcon fontSize="small" />} onClick={openPlan}>
          Open plan
        </Button>
      </Box>

      <Dialog open={open} onClose={() => setOpen(false)} aria-labelledby={titleId} fullWidth maxWidth="xl" slotProps={{ paper: { sx: { height: 'min(88vh, 900px)' } } }}>
        {/* The title holds only the name: MUI names the window after the whole title element. */}
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center', pr: 1.5 }}>
          <DialogTitle id={titleId} sx={{ flex: 1 }}>
            {name}
          </DialogTitle>
          <Typography variant="body2" color="text.secondary" sx={{ display: { xs: 'none', md: 'block' } }}>
            Drag bars to change dates, drag their ends to link tasks, double-click to edit. Changes save as you go.
          </Typography>
          <IconButton aria-label="Close plan" onClick={() => setOpen(false)}>
            <CloseIcon />
          </IconButton>
        </Stack>
        <DialogContent dividers sx={{ p: 0, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
          {open && (
            <Suspense fallback={<LoadingState label="Loading the plan" rows={4} />}>
              <GanttView item={item} onChange={(plan) => onChange(plan)} />
            </Suspense>
          )}
        </DialogContent>
      </Dialog>
    </Stack>
  );
}
