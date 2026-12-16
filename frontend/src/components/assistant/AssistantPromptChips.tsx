import TuneIcon from '@mui/icons-material/Tune';
import { Box, Button, Chip, Stack, Typography } from '@mui/material';
import { useState } from 'react';
import { useQuickQuestions } from '../../hooks/quickQuestions';
import { assistantPromptsFor, type AssistantScope } from '../../lib/quickQuestions';
import { QuickQuestionsEditor, scopeName } from '../settings/QuickQuestionsEditor';

interface Props {
  /** Which assistant box: the desk's bar or Home's. */
  scope: AssistantScope;
  /** The box's own ready-made questions. */
  builtIn: readonly string[];
  /** Names the chips for assistive technology, e.g. "Suggested requests". */
  label: string;
  disabled: boolean;
  onAsk: (prompt: string) => void;
}

/**
 * The quick-question chips of an assistant box: its built-in ones (unless hidden) and the person's
 * own, with "Edit quick questions" to change them right here (also in Settings › Quick questions).
 */
export function AssistantPromptChips({ scope, builtIn, label, disabled, onAsk }: Props) {
  const quick = useQuickQuestions();
  const [editing, setEditing] = useState(false);
  const chips = assistantPromptsFor(quick.settings, scope, builtIn);

  if (editing) {
    return (
      <Stack spacing={1.5} sx={{ borderTop: 1, borderColor: 'divider', pt: 1.5, maxHeight: '50vh', overflowY: 'auto' }}>
        <Typography variant="h3" component="h3">
          Quick questions for the {scopeName(scope)}
        </Typography>
        <QuickQuestionsEditor kind={scope} builtIn={builtIn} />
        <Box>
          <Button variant="contained" size="small" onClick={() => setEditing(false)}>
            Done
          </Button>
        </Box>
      </Stack>
    );
  }

  return (
    <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap', alignItems: 'center' }}>
      <Stack direction="row" spacing={1} useFlexGap role="group" aria-label={label} sx={{ flexWrap: 'wrap' }}>
        {chips.map((c) => (
          <Chip key={c.key} label={c.label} variant="outlined" disabled={disabled} onClick={() => onAsk(c.prompt)} sx={{ minHeight: 32 }} />
        ))}
      </Stack>
      {quick.save && (
        <Button size="small" color="inherit" startIcon={<TuneIcon fontSize="small" />} onClick={() => setEditing(true)} sx={{ color: 'text.secondary' }}>
          Edit quick questions
        </Button>
      )}
    </Stack>
  );
}
