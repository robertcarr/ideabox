import AutoAwesomeIcon from '@mui/icons-material/AutoAwesomeOutlined';
import { Alert, Box, Button, Chip, LinearProgress, Paper, Stack, TextField, Typography } from '@mui/material';
import { useState, type FormEvent } from 'react';
import type { DashboardData } from '../../hooks/useDashboard';
import { useAiAllowance } from '../../hooks/useAiAllowance';
import { useHomeAssistant } from '../../hooks/useHomeAssistant';
import { HOME_PROMPTS } from '../../lib/homeAssistant';
import type { ID } from '../../lib/types';
import { AiCoachSettings } from '../shell/AiCoachSettings';

interface Props {
  data: DashboardData;
  /** The most active idea, offered as a one-click "Analyze …". */
  featuredIdea?: { id: ID; title: string };
  onOpenIdea: (id: ID) => void;
}

/** Ask the assistant about any or all of your ideas. It reads; it does not change anything. */
export function HomeAssistant({ data, featuredIdea, onOpenIdea }: Props) {
  const assistant = useHomeAssistant(data);
  const allowance = useAiAllowance(assistant.answer ?? assistant.error);
  const [prompt, setPrompt] = useState('');
  const [coachOpen, setCoachOpen] = useState(false);
  const titles = new Map(data.ideas.map((i) => [i.id, i.title || 'Untitled idea']));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void assistant.ask(prompt);
  };
  const quick = [...(featuredIdea ? [`Analyze ${featuredIdea.title}`] : []), ...HOME_PROMPTS];

  return (
    <Paper component="section" aria-labelledby="home-assistant-title" variant="outlined" sx={{ p: { xs: 2, md: 3 } }}>
      <Stack spacing={2}>
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
          <AutoAwesomeIcon color="primary" aria-hidden="true" />
          <Typography id="home-assistant-title" variant="h2" sx={{ flex: 1 }}>
            Ask about your ideas
          </Typography>
          {assistant.usesAi && (
            <Button size="small" onClick={() => setCoachOpen(true)}>
              Personalize your coach
            </Button>
          )}
        </Stack>
        {assistant.usesAi && <AiCoachSettings open={coachOpen} onClose={() => setCoachOpen(false)} />}
        {allowance && (
          <Typography variant="body2" color={allowance.left === 0 ? 'error' : 'text.secondary'} sx={{ mt: -1 }}>
            {allowance.left} of {allowance.perMonth} AI questions left this month on {allowance.planName}
            {allowance.onTrial ? ' (free trial)' : ''}. See Plan & usage in your account menu.
          </Typography>
        )}

        <Stack component="form" direction={{ xs: 'column', sm: 'row' }} spacing={1} onSubmit={submit} sx={{ alignItems: { sm: 'flex-start' } }}>
          <TextField
            label="Your question"
            placeholder="e.g. What should I work on next?"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            fullWidth
            disabled={assistant.busy}
            slotProps={{ htmlInput: { maxLength: 500 } }}
          />
          <Button type="submit" variant="contained" disabled={assistant.busy || !prompt.trim()} sx={{ minHeight: 56, px: 3 }}>
            Ask
          </Button>
        </Stack>

        <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap' }} role="group" aria-label="Suggested questions">
          {quick.map((q) => (
            <Chip
              key={q}
              label={q}
              variant="outlined"
              disabled={assistant.busy}
              onClick={() => {
                setPrompt(q);
                void assistant.ask(q);
              }}
            />
          ))}
        </Stack>

        <Box aria-live="polite">
          {assistant.busy && (
            <Stack spacing={1}>
              <LinearProgress aria-label="Thinking" />
              {assistant.usesAi && (
                <Typography variant="body2" color="text.secondary">
                  Reading your ideas… this can take a few seconds.
                </Typography>
              )}
            </Stack>
          )}
          {assistant.error && (
            <Alert severity="error" role="alert">
              {assistant.error}
            </Alert>
          )}
          {assistant.answer && !assistant.busy && (
            <Stack spacing={1.5} sx={{ borderTop: 1, borderColor: 'divider', pt: 2 }}>
              <Typography variant="h3" component="h3">
                {assistant.answer.heading}
              </Typography>
              {assistant.asked && (
                <Typography variant="body2" color="text.secondary">
                  You asked: {assistant.asked}
                </Typography>
              )}
              {assistant.answer.blocks ? (
                <Stack spacing={1}>
                  {assistant.answer.blocks.map((b, i) =>
                    b.type === 'paragraph' ? (
                      <Typography key={i} sx={{ whiteSpace: 'pre-wrap' }}>
                        {b.text}
                      </Typography>
                    ) : (
                      <Box key={i} component="ul" sx={{ m: 0, pl: 2.5, typography: 'body1', '& li': { mb: 0.5 } }}>
                        {b.items.map((item, j) => (
                          <li key={j}>{item}</li>
                        ))}
                      </Box>
                    ),
                  )}
                  {(assistant.answer.suggested?.length ?? 0) > 0 && (
                    <Alert severity="info" variant="outlined">
                      {suggestedText(assistant.answer.suggested!, titles)} Open the idea to keep or discard{' '}
                      {assistant.answer.suggested!.length === 1 ? 'it' : 'them'}.
                    </Alert>
                  )}
                  <Typography variant="caption" color="text.secondary">
                    Answered by AI from what is on your desks. Check anything important.
                  </Typography>
                </Stack>
              ) : (
                <Box component="ul" sx={{ m: 0, pl: 2.5, typography: 'body1', '& li': { mb: 0.5 } }}>
                  {assistant.answer.points.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </Box>
              )}
              {assistant.answer.ideaIds.length > 0 && (
                <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap' }}>
                  {assistant.answer.ideaIds.slice(0, 4).map((id) => (
                    <Button key={id} size="small" variant="outlined" onClick={() => onOpenIdea(id)}>
                      Open {titles.get(id)}
                    </Button>
                  ))}
                  <Button size="small" color="inherit" onClick={assistant.clear}>
                    Clear
                  </Button>
                </Stack>
              )}
            </Stack>
          )}
        </Box>
      </Stack>
    </Paper>
  );
}

/** "Added 2 suggestions to Jam shop." (or "to 2 ideas"). */
function suggestedText(suggested: { ideaId: string }[], titles: Map<string, string>): string {
  const n = suggested.length;
  const ideas = Array.from(new Set(suggested.map((s) => s.ideaId)));
  const where = ideas.length === 1 ? (titles.get(ideas[0]) ?? 'an idea') : `${ideas.length} ideas`;
  return `Added ${n} suggestion${n === 1 ? '' : 's'} to ${where}.`;
}
