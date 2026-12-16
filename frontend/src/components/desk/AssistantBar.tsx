import AutoAwesomeIcon from '@mui/icons-material/AutoAwesomeOutlined';
import CloseIcon from '@mui/icons-material/Close';
import HideIcon from '@mui/icons-material/KeyboardArrowDown';
import { Alert, Box, Button, CircularProgress, IconButton, Paper, Stack, TextField, Tooltip, Typography } from '@mui/material';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import type { UseAssistant } from '../../hooks/useAssistant';
import { desk } from '../../theme/tokens';
import { deskQuickPrompts } from '../../lib/assistant';
import { AssistantPromptChips } from '../assistant/AssistantPromptChips';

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

const COLLAPSED_KEY = 'ideaboard:v1:assistantBarCollapsed';

/** Whether the bar is folded away; remembered in this browser, like grid snap. */
function useCollapsed(): [boolean, (collapsed: boolean) => void] {
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem(COLLAPSED_KEY) === 'yes';
    } catch {
      return false;
    }
  });
  const set = useCallback((next: boolean) => {
    setCollapsed(next);
    try {
      localStorage.setItem(COLLAPSED_KEY, next ? 'yes' : 'no');
    } catch {
      // Private mode or storage full: the setting lasts for this visit only.
    }
  }, []);
  return [collapsed, set];
}

/**
 * Where people talk to the assistant. It can be folded down to a small button to free the desk.
 * New items it makes land on the desk as
 * suggestions; changes to existing content are confirmed here first.
 */
export function AssistantBar({ assistant, onAsk }: Props) {
  const [prompt, setPrompt] = useState('');
  const { busy, error, message, blocks, suggestedCount, usesAi, proposal } = assistant;
  const [collapsed, setCollapsed] = useCollapsed();
  const input = useRef<HTMLInputElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  // Focus follows the person's choice: into the question box when opened, back to the button when folded.
  const moved = useRef(false);
  useEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    (collapsed ? opener.current : input.current)?.focus();
  }, [collapsed]);
  const toggle = (next: boolean) => {
    moved.current = true;
    setCollapsed(next);
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!prompt.trim() || busy) return;
    onAsk(prompt);
    setPrompt('');
  };

  if (collapsed) {
    const waiting = Boolean(message || blocks || proposal || error);
    return (
      <Box data-tour="assistant-bar" sx={{ position: 'absolute', left: '50%', bottom: 16, transform: 'translateX(-50%)', zIndex: desk.layers.overlay }}>
        <Button
          ref={opener}
          variant="contained"
          aria-expanded="false"
          onClick={() => toggle(false)}
          startIcon={busy ? <CircularProgress size={16} color="inherit" aria-hidden="true" /> : <AutoAwesomeIcon />}
          sx={{ borderRadius: 999, px: 2.5, boxShadow: 3 }}
        >
          {busy ? 'Thinking…' : waiting ? 'See the answer' : 'Ask the assistant'}
        </Button>
      </Box>
    );
  }

  return (
    <Paper
      variant="outlined"
      data-tour="assistant-bar"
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
          {(message || blocks || proposal) && (
            <Stack direction="row" spacing={1} sx={{ alignItems: 'flex-start' }}>
              <AutoAwesomeIcon fontSize="small" color="primary" sx={{ mt: 0.25 }} aria-hidden="true" />
              <Stack spacing={1} sx={{ flex: 1, minWidth: 0 }}>
                {message && <Typography variant="body1">{message}</Typography>}
                {blocks && (
                  // A long answer scrolls inside the bar instead of covering the desk.
                  <Stack spacing={1} tabIndex={0} aria-label="Assistant's answer" sx={{ maxHeight: '40vh', overflowY: 'auto', pr: 1 }}>
                    {blocks.map((b, i) =>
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
                    {suggestedCount > 0 && (
                      <Alert severity="info" variant="outlined">
                        Added {suggestedCount === 1 ? 'a suggestion' : `${suggestedCount} suggestions`} to this desk. Keep or discard{' '}
                        {suggestedCount === 1 ? 'it' : 'them'} on the desk.
                      </Alert>
                    )}
                    <Typography variant="caption" color="text.secondary">
                      Answered by AI from this desk. Check anything important.
                    </Typography>
                  </Stack>
                )}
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
            inputRef={input}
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
          <Tooltip title="Hide the assistant">
            <IconButton aria-label="Hide the assistant" aria-expanded="true" onClick={() => toggle(true)} sx={{ minWidth: 44, minHeight: 44 }}>
              <HideIcon />
            </IconButton>
          </Tooltip>
        </Stack>

        <AssistantPromptChips scope="desk" builtIn={deskQuickPrompts(usesAi)} label="Suggested requests" disabled={busy} onAsk={onAsk} />
      </Stack>
    </Paper>
  );
}
