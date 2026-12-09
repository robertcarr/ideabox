import { Box, Button, Card, CardActionArea, CardContent, Checkbox, Chip, Paper, Stack, Typography } from '@mui/material';
import { useDashboard } from '../../hooks/useDashboard';
import type { ID } from '../../lib/types';
import { EmptyState, ErrorState, LoadingState } from '../StateViews';
import { PriorityBadge } from '../PriorityPicker';
import { ActivityTile } from './ActivityTile';
import { HomeAssistant } from './HomeAssistant';

const dayFmt = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
const timeFmt = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Paper component="section" variant="outlined" aria-label={title} sx={{ p: 2.5, flex: '1 1 340px', minWidth: 0 }}>
      <Typography variant="label" component="h2" color="text.secondary" sx={{ display: 'block', mb: 1.5 }}>
        {title}
      </Typography>
      {children}
    </Paper>
  );
}

/** Home: what is due across every idea, and a card per idea. */
export function HomeView({ onOpenIdea }: { onOpenIdea: (id: ID) => void }) {
  const { status, error, reload, todos, reminders, summaries, toggleTodo, data } = useDashboard();
  const featured = summaries[0]?.activity.score ? { id: summaries[0].idea.id, title: summaries[0].idea.title } : undefined;

  return (
    <Box component="main" sx={{ flex: 1, overflow: 'auto', px: 3, py: 3 }}>
      <Stack spacing={3} sx={{ maxWidth: 1200, mx: 'auto' }}>
        <Typography variant="h1">Home</Typography>
        {status === 'loading' && <LoadingState label="Loading your ideas" rows={2} height={160} />}
        {status === 'error' && <ErrorState message={error ?? 'Could not load your ideas.'} onRetry={reload} />}
        {status === 'ready' && (
          <>
            <HomeAssistant data={data} featuredIdea={featured} onOpenIdea={onOpenIdea} />
            <Stack direction="row" spacing={3} useFlexGap sx={{ flexWrap: 'wrap' }}>
              <Section title="Up next, all ideas">
                {todos.length === 0 ? (
                  <Typography color="text.secondary">No open to-dos. Nice.</Typography>
                ) : (
                  <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0 }}>
                    {todos.slice(0, 8).map((t) => (
                      <Stack component="li" key={t.todo.id} direction="row" spacing={1} sx={{ alignItems: 'center', minHeight: 44 }}>
                        <Checkbox
                          checked={t.todo.done}
                          onChange={() => toggleTodo(t)}
                          slotProps={{ input: { 'aria-label': `Done: ${t.todo.text}` } }}
                        />
                        <Stack sx={{ flex: 1, minWidth: 0 }}>
                          <Typography variant="body1">{t.todo.text || 'Untitled to-do'}</Typography>
                          <Typography variant="body2" color="text.secondary">
                            {t.idea.title}
                            {t.todo.due ? ` · ${dayFmt.format(new Date(`${t.todo.due}T12:00:00`))}` : ''}
                          </Typography>
                        </Stack>
                      </Stack>
                    ))}
                  </Box>
                )}
              </Section>
              <Section title="Reminders">
                {reminders.length === 0 ? (
                  <Typography color="text.secondary">No reminders set.</Typography>
                ) : (
                  <Stack component="ul" spacing={1.5} sx={{ listStyle: 'none', m: 0, p: 0 }}>
                    {reminders.slice(0, 6).map((r) => (
                      <Stack component="li" key={r.itemId}>
                        <Typography variant="body1">{r.text || 'Untitled reminder'}</Typography>
                        <Typography variant="body2" color="text.secondary">
                          {r.idea.title} · {timeFmt.format(new Date(r.at))}
                        </Typography>
                      </Stack>
                    ))}
                  </Stack>
                )}
              </Section>
            </Stack>

            <Typography variant="h2">Your ideas, most active first</Typography>
            {summaries.length === 0 ? (
              <EmptyState title="No ideas yet">Use the + button in the top bar to start one.</EmptyState>
            ) : (
              <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 2 }}>
                {summaries.map(({ idea, itemCount, openTodos, pendingSuggestions, activity }) => (
                  <Card key={idea.id} variant="outlined">
                    <CardActionArea
                      onClick={() => onOpenIdea(idea.id)}
                      // Content starts at the top, so cards of different lengths line up.
                      sx={{ height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'stretch', justifyContent: 'flex-start' }}
                    >
                      <CardContent>
                        <Stack spacing={1}>
                          <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                            <Box aria-hidden="true" sx={{ width: 10, height: 10, borderRadius: '50%', bgcolor: `idea.${idea.color}` }} />
                            <Typography variant="h3" component="h3">
                              {idea.title}
                            </Typography>
                          </Stack>
                          {idea.priority && <PriorityBadge priority={idea.priority} />}
                          {idea.description && (
                            <Typography variant="body2" sx={{ overflowWrap: 'anywhere' }}>
                              {idea.description}
                            </Typography>
                          )}
                          <Typography variant="body2" color="text.secondary">
                            {itemCount} item{itemCount === 1 ? '' : 's'} · {openTodos} open to-do{openTodos === 1 ? '' : 's'}
                          </Typography>
                          {pendingSuggestions > 0 && (
                            <Typography variant="body2" color="primary.dark">
                              {pendingSuggestions} suggestion{pendingSuggestions === 1 ? '' : 's'} to review
                            </Typography>
                          )}
                          <ActivityTile activity={activity} ideaTitle={idea.title} />
                          {idea.tags.length > 0 && (
                            <Stack direction="row" spacing={0.5} useFlexGap sx={{ flexWrap: 'wrap' }}>
                              {idea.tags.map((t) => (
                                <Chip key={t} label={t} size="small" variant="outlined" />
                              ))}
                            </Stack>
                          )}
                        </Stack>
                      </CardContent>
                    </CardActionArea>
                  </Card>
                ))}
              </Box>
            )}
            <Box>
              <Button variant="text" onClick={reload}>
                Refresh
              </Button>
            </Box>
          </>
        )}
      </Stack>
    </Box>
  );
}
