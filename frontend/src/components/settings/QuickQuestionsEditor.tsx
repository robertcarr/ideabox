import AddIcon from '@mui/icons-material/Add';
import DeleteIcon from '@mui/icons-material/DeleteOutlined';
import EditIcon from '@mui/icons-material/EditOutlined';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  FormControl,
  FormControlLabel,
  FormLabel,
  IconButton,
  Radio,
  RadioGroup,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import { useId, useState, type FormEvent } from 'react';
import { useQuickQuestions } from '../../hooks/quickQuestions';
import { ITEM_ACTIONS } from '../../lib/analyze';
import {
  QUICK_QUESTION_LIMITS,
  builtInHidden,
  customQuestionsFor,
  isAssistantScope,
  newQuickQuestionId,
  withBuiltInHidden,
  withQuestion,
  withoutQuestion,
  type QuickQuestion,
  type QuickQuestionScope,
} from '../../lib/quickQuestions';
import { findKind } from '../../plugins/registry';

/** Where a question shows, in words: "All cards", "Note cards", "Desk assistant". */
export function scopeName(scope: QuickQuestionScope): string {
  if (scope === 'all') return 'All cards';
  if (scope === 'desk') return 'Desk assistant';
  if (scope === 'home') return 'Home assistant';
  return `${findKind(scope)?.name ?? scope} cards`;
}

/** "on all cards", "on Note cards", "in the desk assistant". */
function where(scope: QuickQuestionScope): string {
  if (scope === 'desk') return 'in the desk assistant';
  if (scope === 'home') return "in Home's assistant";
  return `on ${scope === 'all' ? 'all cards' : scopeName(scope)}`;
}

/** A kind of card, where a question can show on all cards or only this kind. */
const isCardKind = (scope: QuickQuestionScope) => scope !== 'all' && !isAssistantScope(scope);

function QuestionForm({ initial, kind, onSave, onCancel }: { initial: QuickQuestion; kind: QuickQuestionScope; onSave: (q: QuickQuestion) => void; onCancel: () => void }) {
  const [label, setLabel] = useState(initial.label);
  const [prompt, setPrompt] = useState(initial.prompt);
  const [scope, setScope] = useState<QuickQuestionScope>(initial.scope);
  const [error, setError] = useState<string | null>(null);
  const scopeId = useId();

  const submit = (e: FormEvent) => {
    e.preventDefault();
    e.stopPropagation(); // the panel's own form, if any, must not submit too
    if (!label.trim()) {
      setError('Give the button a label.');
      return;
    }
    onSave({ ...initial, label, prompt, scope });
  };

  return (
    <Stack component="form" spacing={1.5} onSubmit={submit} noValidate aria-label={initial.label ? `Edit ${initial.label}` : 'New quick question'} sx={{ p: 1.5, border: 1, borderColor: 'divider', borderRadius: 1 }}>
      <TextField
        label="Button label"
        value={label}
        onChange={(e) => setLabel(e.target.value)}
        size="small"
        autoFocus
        required
        error={Boolean(error)}
        helperText={error ?? `Short, like "Price check". ${label.length} / ${QUICK_QUESTION_LIMITS.label}`}
        slotProps={{ htmlInput: { maxLength: QUICK_QUESTION_LIMITS.label }, formHelperText: { role: error ? 'alert' : undefined } }}
      />
      <TextField
        label="Question to ask (optional)"
        value={prompt}
        onChange={(e) => setPrompt(e.target.value)}
        size="small"
        multiline
        minRows={2}
        maxRows={5}
        helperText="Leave empty to ask the label itself."
        slotProps={{ htmlInput: { maxLength: QUICK_QUESTION_LIMITS.prompt } }}
      />
      {isCardKind(kind) && (
        <FormControl>
          <FormLabel id={scopeId} sx={{ typography: 'body2' }}>
            Show it on
          </FormLabel>
          <RadioGroup row aria-labelledby={scopeId} value={scope} onChange={(e) => setScope(e.target.value)}>
            <FormControlLabel value="all" control={<Radio size="small" />} label="All cards" />
            <FormControlLabel value={kind} control={<Radio size="small" />} label={`Only ${scopeName(kind)}`} />
          </RadioGroup>
        </FormControl>
      )}
      <Stack direction="row" spacing={1}>
        <Button type="submit" variant="contained" size="small">
          Save question
        </Button>
        <Button size="small" color="inherit" onClick={onCancel}>
          Cancel
        </Button>
      </Stack>
    </Stack>
  );
}

/**
 * Edit the quick questions for one kind of card (`kind`), for all cards ('all'), or for an assistant
 * box ('desk', 'home'): the person's own questions, and whether the built-in ones show (`builtIn`
 * names them; the cards' own by default). Changes save straight away.
 */
export function QuickQuestionsEditor({ kind, builtIn = ITEM_ACTIONS.map((a) => a.label) }: { kind: QuickQuestionScope; builtIn?: readonly string[] }) {
  const { settings, save, error } = useQuickQuestions();
  const [editing, setEditing] = useState<QuickQuestion | null>(null);
  if (!save) return null;

  const own = customQuestionsFor(settings, kind);
  const hiddenEverywhere = isCardKind(kind) && settings.hideBuiltIn.includes('all');
  const full = settings.questions.length >= QUICK_QUESTION_LIMITS.count;
  const builtInNames = builtIn.join(', ');

  return (
    <Stack spacing={2}>
      <Box>
        <FormControlLabel
          control={
            <Checkbox
              checked={!builtInHidden(settings, kind)}
              disabled={hiddenEverywhere}
              onChange={(e) => void save(withBuiltInHidden(settings, kind, !e.target.checked))}
            />
          }
          label={`Show the built-in questions ${where(kind)}`}
        />
        <Typography variant="body2" color="text.secondary" sx={{ ml: 4 }}>
          {hiddenEverywhere ? 'They are hidden on all cards (Settings › Quick questions › All cards).' : `${builtInNames}. Turn this off to use only your own questions.`}
        </Typography>
      </Box>

      <Stack spacing={1}>
        <Typography variant="label" component="h3">
          Your questions
        </Typography>
        {own.length === 0 && !editing && (
          <Typography variant="body2" color="text.secondary">
            None yet. Add a question you ask often, like "{isAssistantScope(kind) ? 'What should I focus on this week?' : 'What would a customer say about this?'}".
          </Typography>
        )}
        <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0, display: 'grid', gap: 1 }}>
          {own.map((q) =>
            editing?.id === q.id ? (
              <li key={q.id}>
                <QuestionForm
                  initial={q}
                  kind={kind}
                  onCancel={() => setEditing(null)}
                  onSave={(next) => {
                    void save(withQuestion(settings, next));
                    setEditing(null);
                  }}
                />
              </li>
            ) : (
              <Stack component="li" key={q.id} direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography sx={{ fontWeight: 600 }}>{q.label}</Typography>
                  {q.prompt && (
                    <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>
                      {q.prompt}
                    </Typography>
                  )}
                </Box>
                {isCardKind(kind) && <Chip size="small" variant="outlined" label={scopeName(q.scope)} />}
                <Tooltip title="Edit">
                  <IconButton size="small" aria-label={`Edit ${q.label}`} onClick={() => setEditing(q)}>
                    <EditIcon fontSize="small" />
                  </IconButton>
                </Tooltip>
                <Tooltip title="Delete">
                  <IconButton size="small" aria-label={`Delete ${q.label}`} onClick={() => void save(withoutQuestion(settings, q.id))}>
                    <DeleteIcon fontSize="small" />
                  </IconButton>
                </Tooltip>
              </Stack>
            ),
          )}
        </Box>
        {editing && !settings.questions.some((q) => q.id === editing.id) ? (
          <QuestionForm
            initial={editing}
            kind={kind}
            onCancel={() => setEditing(null)}
            onSave={(next) => {
              void save(withQuestion(settings, next));
              setEditing(null);
            }}
          />
        ) : (
          <Box>
            <Button
              size="small"
              startIcon={<AddIcon />}
              disabled={full || Boolean(editing)}
              onClick={() => setEditing({ id: newQuickQuestionId(), label: '', prompt: '', scope: kind })}
            >
              Add a question
            </Button>
            {full && (
              <Typography variant="body2" color="text.secondary">
                That's the most you can have ({QUICK_QUESTION_LIMITS.count}). Delete one to add another.
              </Typography>
            )}
          </Box>
        )}
      </Stack>
      {error && <Alert severity="error">{error}</Alert>}
    </Stack>
  );
}
