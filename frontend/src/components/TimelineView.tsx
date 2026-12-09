import { Box, Paper, Stack, Typography } from '@mui/material';
import { useMemo } from 'react';
import type { UseDesk } from '../hooks/useDesk';
import { datedEntries } from '../lib/assistant';
import { EmptyState, ErrorState, LoadingState } from './StateViews';

const fmt = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' });

/** Everything on the desk with a date, in order. */
export function TimelineView({ desk }: { desk: UseDesk }) {
  const entries = useMemo(() => datedEntries(desk.items), [desk.items]);

  return (
    <Box sx={{ flex: 1, overflow: 'auto', borderTop: 1, borderColor: 'desk.line', px: 3, py: 3 }}>
      <Stack spacing={2} sx={{ maxWidth: 760, mx: 'auto' }}>
        {desk.status === 'loading' && <LoadingState label="Loading timeline" rows={3} height={64} />}
        {desk.status === 'error' && <ErrorState message={desk.error ?? 'Could not load the timeline.'} onRetry={desk.reload} />}
        {desk.status === 'ready' && entries.length === 0 && (
          <EmptyState title="Nothing is scheduled">Give a to-do a due date or add a reminder, and it will appear here.</EmptyState>
        )}
        {entries.length > 0 && (
          <Paper variant="outlined" component="ol" sx={{ listStyle: 'none', m: 0, p: 0 }}>
            {entries.map((e, n) => (
              <Stack
                component="li"
                key={`${e.date}-${n}`}
                direction="row"
                spacing={3}
                sx={{ px: 3, py: 2, borderTop: n === 0 ? 0 : 1, borderColor: 'desk.line' }}
              >
                <Typography variant="body2" color="text.secondary" sx={{ minWidth: 112 }}>
                  {fmt.format(new Date(`${e.date}T12:00:00`))}
                </Typography>
                <Typography variant="body1">{e.text}</Typography>
              </Stack>
            ))}
          </Paper>
        )}
      </Stack>
    </Box>
  );
}
