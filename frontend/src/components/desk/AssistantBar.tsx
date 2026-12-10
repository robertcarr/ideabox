import AutoAwesomeIcon from '@mui/icons-material/AutoAwesomeOutlined';
import CloseIcon from '@mui/icons-material/Close';
import { Alert, Box, Button, Chip, CircularProgress, IconButton, Paper, Stack, TextField, Typography } from '@mui/material';
import { useState, type FormEvent } from 'react';
import type { UseAssistant } from '../../hooks/useAssistant';
import { desk } from '../../theme/tokens';
import { QUICK_PROMPTS } from '../../lib/assistant';

interface Props {
  assistant: UseAssistant;
  onAsk: (prompt: string) => void;
}

function describeProposal(p: NonNullable<UseAssistant['proposal']>): string {
  const parts: string[] = [];
  if (p.moves.length) parts.push(`move ${p.moves.length} item${p.moves.length === 1 ? '' : 's'}`);
  if (p.tags.length) parts.push(`add the tag${p.tags.length === 1 ? '' : 's'} ${p.tags.join(', ')}`);
  return `Apply this? It will ${parts.join(' and ')}.`;
}

/**
 * Where people talk to the assistant. New items it makes land on the desk as
 * suggestions; changes to existing content are confirmed here first.
 */
export function AssistantBar({ assistant, onAsk }: Props) {
  const [prompt, setPrompt] = useState('');
  const { busy, error, message, proposal } = assistant;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!prompt.trim() || busy) return;
    onAsk(prompt);
    setPrompt('');
  };

  return (
    <Paper
      variant="outlined"
      sx={{
        position: 'absolute',
        left: '50%',
        bottom: 16,
        transform: 'translateX(-50%)',
        width: 'min(720px, calc(100% - 32px))',
        zIndex: desk.layers.overlay,
        p: 1.5,
        borderRadius: 2,
      }}
    >
      <Stack spacing={1}>
        <Box aria-live="polite">
          {(message || proposal) && (
            <Stack direction="row" spacing={1} sx={{ alignItems: 'flex-start' }}>
              <AutoAwesomeIcon fontSize="small" color="primary" sx={{ mt: 0.25 }} aria-hidden="true" />
              <Stack spacing={1} sx={{ flex: 1 }}>
                {message && <Typography variant="body1">{message}</Typography>}
                {proposal && (
                  <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap', alignItems: 'center' }}>
                    <Typography variant="body2" color="text.secondary">
                      {describeProposal(proposal)}
                    </Typography>
                    <Button variant="contained" size="small" onClick={assistant.confirm}>
                      Apply
                    </Button>
                    <Button variant="outlined" size="small" color="inherit" onClick={assistant.decline}>
                      Cancel
                    </Button>
                  </Stack>
                )}
              </Stack>
              <IconButton aria-label="Dismiss assistant message" size="small" onClick={assistant.dismiss}>
                <CloseIcon fontSize="small" />
              </IconButton>
            </Stack>
          )}
          {error && (
            <Alert severity="error" role="alert" onClose={assistant.dismiss}>
              {error}
            </Alert>
          )}
        </Box>

        <Stack component="form" direction="row" spacing={1} onSubmit={submit} sx={{ alignItems: 'flex-start' }}>
          <TextField
            label="Ask the assistant"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            size="small"
            fullWidth
            disabled={busy}
            slotProps={{ htmlInput: { maxLength: 500 } }}
            sx={{ '& .MuiInputBase-root': { minHeight: 44 } }}
          />
          <Button type="submit" variant="contained" disabled={busy || !prompt.trim()} sx={{ minWidth: 80 }}>
            {busy ? <CircularProgress size={20} color="inherit" aria-label="Thinking" /> : 'Ask'}
          </Button>
        </Stack>

        <Stack direction="row" spacing={1} useFlexGap aria-label="Suggested requests" sx={{ flexWrap: 'wrap' }}>
          {QUICK_PROMPTS.map((p) => (
            <Chip key={p} label={p} variant="outlined" onClick={() => onAsk(p)} disabled={busy} sx={{ minHeight: 32 }} />
          ))}
        </Stack>
      </Stack>
    </Paper>
  );
}
