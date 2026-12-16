import AutoAwesomeIcon from '@mui/icons-material/AutoAwesomeOutlined';
import CloseIcon from '@mui/icons-material/Close';
import TuneIcon from '@mui/icons-material/Tune';
import { Alert, Box, Button, IconButton, LinearProgress, Popover, Stack, TextField, Tooltip, Typography } from '@mui/material';
import { useId, useState, type FormEvent, type KeyboardEvent } from 'react';
import { useDataApi } from '../../hooks/dataApi';
import { useQuickQuestions } from '../../hooks/quickQuestions';
import { useItemAnalysis } from '../../hooks/useItemAnalysis';
import { quickQuestionsFor } from '../../lib/quickQuestions';
import type { DeskItem } from '../../lib/types';
import { QuickQuestionsEditor, scopeName } from '../settings/QuickQuestionsEditor';

interface Props {
  item: DeskItem;
  /** The item's accessible name, e.g. "Sticky note: Check who already sells this". */
  label: string;
}

/**
 * A sparkle button that opens a small assistant panel for one item:
 * one click for a quick action, or type specific instructions.
 * Results stay in the panel until the person pins them to the desk.
 */
export function AnalyzeItemButton({ item, label }: Props) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [prompt, setPrompt] = useState('');
  const analysis = useItemAnalysis(item);
  const usesAi = Boolean(useDataApi().askAssistant);
  const quick = useQuickQuestions();
  const buttons = quickQuestionsFor(quick.settings, item.kind);
  const [editingQuestions, setEditingQuestions] = useState(false);
  const titleId = useId();
  const busy = analysis.status === 'loading';

  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    if (!prompt.trim() || busy) return;
    void analysis.run({ prompt });
  };

  const onPromptKey = (e: KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  };

  const { result, pinned } = analysis;

  return (
    <>
      <Tooltip title="Ask the assistant">
        <IconButton
          aria-label={`Ask the assistant about ${label}`}
          aria-haspopup="dialog"
          aria-expanded={Boolean(anchor)}
          size="small"
          onClick={(e) => setAnchor(e.currentTarget)}
          sx={{ color: 'primary.main' }}
        >
          <AutoAwesomeIcon fontSize="small" />
        </IconButton>
      </Tooltip>

      <Popover
        open={Boolean(anchor)}
        anchorEl={anchor}
        onClose={() => {
          setAnchor(null);
          setEditingQuestions(false);
        }}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        slotProps={{ paper: { role: 'dialog', 'aria-labelledby': titleId, sx: { width: 380, maxWidth: 'calc(100vw - 32px)', p: 2 } } as object }}
      >
        <Stack spacing={1.5}>
          <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
            <AutoAwesomeIcon fontSize="small" color="primary" aria-hidden="true" />
            <Typography id={titleId} variant="h3" component="h2" sx={{ flex: 1 }}>
              Ask about this item
            </Typography>
            <IconButton aria-label="Close" size="small" onClick={() => setAnchor(null)}>
              <CloseIcon fontSize="small" />
            </IconButton>
          </Stack>
          <Typography variant="body2" color="text.secondary" sx={{ mt: -1 }}>
            {label}
          </Typography>

          {editingQuestions ? (
            <Stack spacing={1.5} sx={{ borderTop: 1, borderColor: 'divider', pt: 1.5 }}>
              <Typography variant="h3" component="h3">
                Quick questions for {scopeName(item.kind)}
              </Typography>
              <QuickQuestionsEditor kind={item.kind} />
              <Box>
                <Button variant="contained" size="small" onClick={() => setEditingQuestions(false)}>
                  Done
                </Button>
              </Box>
            </Stack>
          ) : (
            <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap', alignItems: 'center' }}>
              <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap' }} role="group" aria-label="Quick actions">
                {buttons.map((b, n) => (
                  <Button
                    key={b.key}
                    variant={n === 0 ? 'contained' : 'outlined'}
                    color={n === 0 ? 'primary' : 'inherit'}
                    size="small"
                    autoFocus={n === 0}
                    disabled={busy}
                    onClick={() => void analysis.run(b.request)}
                  >
                    {b.label}
                  </Button>
                ))}
              </Stack>
              {quick.save && (
                <Button size="small" color="inherit" startIcon={<TuneIcon fontSize="small" />} onClick={() => setEditingQuestions(true)} sx={{ color: 'text.secondary' }}>
                  Edit quick questions
                </Button>
              )}
            </Stack>
          )}

          {!editingQuestions && (
            <>
          <Stack component="form" direction="row" spacing={1} onSubmit={submit} sx={{ alignItems: 'flex-start' }}>
            <TextField
              label="Or give specific instructions"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={onPromptKey}
              size="small"
              fullWidth
              multiline
              maxRows={3}
              disabled={busy}
              slotProps={{ htmlInput: { maxLength: 500 } }}
            />
            <Button type="submit" variant="outlined" disabled={busy || !prompt.trim()}>
              Ask
            </Button>
          </Stack>

          <Box aria-live="polite" sx={{ minHeight: 4 }}>
            {busy && (
              <Stack spacing={1}>
                <LinearProgress aria-label="Analyzing" />
                <Typography variant="body2" color="text.secondary">
                  Analyzing…
                </Typography>
              </Stack>
            )}
            {analysis.status === 'error' && (
              <Alert
                severity="error"
                action={
                  <Button color="inherit" size="small" onClick={analysis.retry}>
                    Retry
                  </Button>
                }
              >
                {analysis.error}
              </Alert>
            )}
            {analysis.status === 'ready' && result && (
              <Stack spacing={1} sx={{ borderTop: 1, borderColor: 'divider', pt: 1.5 }}>
                <Typography variant="h3" component="h3">
                  {result.heading}
                </Typography>
                {result.prompt && (
                  <Typography variant="body2" color="text.secondary">
                    You asked: {result.prompt}
                  </Typography>
                )}
                <Box component="ul" sx={{ m: 0, pl: 2.5, typography: 'body1' }}>
                  {result.points.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </Box>
                {usesAi && (
                  <Typography variant="caption" color="text.secondary">
                    Answered by AI from this item and your desk. Check anything important.
                  </Typography>
                )}
                <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap', alignItems: 'center' }}>
                  {/* aria-disabled, not disabled: a disabled button would drop keyboard focus out of the panel. */}
                  <Button
                    variant="contained"
                    size="small"
                    aria-disabled={pinned.note}
                    onClick={() => !pinned.note && void analysis.pinNote()}
                    sx={pinned.note ? { opacity: 0.6, cursor: 'default' } : undefined}
                  >
                    {pinned.note ? 'Pinned as note' : 'Pin as note'}
                  </Button>
                  {result.todos.length > 0 && (
                    <Button
                      variant="outlined"
                      size="small"
                      aria-disabled={pinned.todos}
                      onClick={() => !pinned.todos && void analysis.addTodos()}
                      sx={pinned.todos ? { opacity: 0.6, cursor: 'default' } : undefined}
                    >
                      {pinned.todos ? 'To-dos added' : `Add ${result.todos.length} to-do${result.todos.length === 1 ? '' : 's'}`}
                    </Button>
                  )}
                  <Button size="small" color="inherit" onClick={analysis.reset}>
                    Clear
                  </Button>
                </Stack>
                {(pinned.note || pinned.todos) && (
                  <Typography variant="body2" color="text.secondary">
                    Added to the desk, next to this item.
                  </Typography>
                )}
              </Stack>
            )}
          </Box>
            </>
          )}
        </Stack>
      </Popover>
    </>
  );
}
