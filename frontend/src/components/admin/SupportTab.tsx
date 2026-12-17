import RefreshIcon from '@mui/icons-material/Refresh';
import { Box, Button, Chip, LinearProgress, Link, Paper, Stack, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import { useMemo, useState } from 'react';
import { fmtWhen, type AdminApi, type Feedback } from '../../lib/adminApi';
import { EmptyState, ErrorState, LoadingState } from '../StateViews';
import { useLoad } from './useLoad';

type Kind = Feedback['kind'] | 'all';
const KINDS: { id: Kind; label: string }[] = [
  { id: 'all', label: 'Everything' },
  { id: 'problem', label: 'Problems' },
  { id: 'missing', label: 'Missing' },
  { id: 'suggestion', label: 'Suggestions' },
  { id: 'praise', label: 'Praise' },
];

/** The support inbox: what people sent with the feedback button, newest first, with who sent it. */
export function SupportTab({ api }: { api: AdminApi }) {
  const [days, setDays] = useState(90);
  const [kind, setKind] = useState<Kind>('all');
  const feedback = useLoad(() => api.feedback(days), [days]);
  const people = useLoad(() => api.users(), []);
  const byId = useMemo(() => new Map((people.data ?? []).map((u) => [u.id, u])), [people.data]);
  const list = (feedback.data ?? []).filter((f) => kind === 'all' || f.kind === kind);

  return (
    <Stack spacing={2}>
      <Stack direction="row" spacing={2} sx={{ alignItems: 'center', flexWrap: 'wrap' }} useFlexGap>
        <Typography variant="h2" component="h2" sx={{ flex: 1 }}>
          Support
        </Typography>
        <ToggleButtonGroup size="small" exclusive value={days} onChange={(_, v) => v && setDays(v)} aria-label="Period">
          {[30, 90, 365].map((d) => (
            <ToggleButton key={d} value={d}>
              {d === 365 ? 'A year' : `${d} days`}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
        <Button size="small" startIcon={<RefreshIcon />} onClick={feedback.reload} disabled={feedback.loading}>
          Refresh
        </Button>
      </Stack>
      <ToggleButtonGroup size="small" exclusive value={kind} onChange={(_, v) => v && setKind(v)} aria-label="Kind">
        {KINDS.map((k) => (
          <ToggleButton key={k.id} value={k.id}>
            {k.label} ({(feedback.data ?? []).filter((f) => k.id === 'all' || f.kind === k.id).length})
          </ToggleButton>
        ))}
      </ToggleButtonGroup>
      {feedback.loading && <LinearProgress aria-label="Loading" />}
      {feedback.error && <ErrorState message={feedback.error} onRetry={feedback.reload} />}
      {!feedback.data && feedback.loading && <LoadingState label="Loading messages" rows={3} height={72} />}
      {feedback.data && list.length === 0 && <EmptyState title="No messages">Nothing of this kind was sent in this period.</EmptyState>}
      <Stack spacing={1} component="ul" sx={{ listStyle: 'none', p: 0, m: 0 }}>
        {list.map((f) => {
          const from = byId.get(f.userId);
          return (
            <Paper component="li" key={f.id} variant="outlined" sx={{ p: 2, borderLeft: f.kind === 'problem' ? 4 : 1, borderLeftColor: f.kind === 'problem' ? 'error.main' : 'divider' }}>
              <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
                <Chip size="small" label={f.kind} color={f.kind === 'problem' ? 'error' : 'default'} variant={f.kind === 'problem' ? 'filled' : 'outlined'} />
                <Typography variant="body2" sx={{ fontWeight: 600 }}>
                  {f.rating} of 5
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  {fmtWhen(f.createdAt)} · {new Date(f.createdAt).toLocaleString()}
                  {f.view ? ` · from ${f.view}` : ''}
                  {f.appVersion ? ` · ${f.appVersion}` : ''}
                </Typography>
              </Stack>
              <Typography variant="body1" sx={{ mt: 1, whiteSpace: 'pre-wrap' }}>
                {f.message || <em>No message, just a rating.</em>}
              </Typography>
              <Box sx={{ mt: 1 }}>
                {from ? (
                  <Typography variant="body2" color="text.secondary">
                    From {from.name || from.email}
                    {from.email && (
                      <>
                        {' · '}
                        <Link href={`mailto:${from.email}?subject=${encodeURIComponent('Your feedback')}`}>{from.email}</Link>
                      </>
                    )}
                  </Typography>
                ) : (
                  <Typography variant="body2" color="text.secondary">
                    From account {f.userId}
                  </Typography>
                )}
              </Box>
            </Paper>
          );
        })}
      </Stack>
    </Stack>
  );
}
