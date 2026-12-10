import FeedbackIcon from '@mui/icons-material/FeedbackOutlined';
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  Fab,
  Rating,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from '@mui/material';
import { useId, useState, type FormEvent } from 'react';
import { brand } from '../../config/brand';
import { build } from '../../config/build';
import { useDataApi } from '../../hooks/dataApi';
import type { FeedbackKind } from '../../lib/api';
import { desk } from '../../theme/tokens';

const RATINGS: Record<number, string> = { 1: 'Poor', 2: 'Fair', 3: 'Good', 4: 'Very good', 5: 'Excellent' };

const KINDS: { value: FeedbackKind; label: string; prompt: string }[] = [
  { value: 'suggestion', label: 'Suggestion', prompt: 'What should we add or improve?' },
  { value: 'missing', label: "Something's missing", prompt: 'What is missing? What were you trying to do?' },
  { value: 'problem', label: 'Problem', prompt: 'What went wrong?' },
  { value: 'praise', label: 'Praise', prompt: 'What do you like?' },
];

export const MAX_FEEDBACK = 4000;

/** A floating button, on every page, that opens a short feedback form: a rating, what it is about, and a note. */
export function FeedbackButton({ view }: { view: 'home' | 'idea' }) {
  const api = useDataApi();
  const [open, setOpen] = useState(false);
  const [rating, setRating] = useState<number | null>(null);
  const [hover, setHover] = useState(-1);
  const [kind, setKind] = useState<FeedbackKind>('suggestion');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsRating, setNeedsRating] = useState(false);
  const [sent, setSent] = useState(false);
  const titleId = useId();
  const ratingLabelId = useId();
  const kindLabelId = useId();

  const reset = () => {
    setRating(null);
    setKind('suggestion');
    setMessage('');
    setError(null);
    setNeedsRating(false);
    setSent(false);
  };

  const close = () => {
    if (busy) return;
    setOpen(false);
    if (sent) reset();
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!rating) {
      setNeedsRating(true);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.sendFeedback({ rating, kind, message: message.trim(), view, appVersion: `${build.version}+${build.id}` });
      setSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Your feedback could not be sent. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const prompt = KINDS.find((k) => k.value === kind)!.prompt;

  return (
    <>
      <Tooltip title="Send feedback" placement="left">
        <Fab
          color="primary"
          size="medium"
          aria-label="Send feedback"
          onClick={() => setOpen(true)}
          sx={{ position: 'fixed', right: 24, bottom: 24, zIndex: desk.layers.overlay + 100 }}
        >
          <FeedbackIcon />
        </Fab>
      </Tooltip>

      <Dialog open={open} onClose={close} aria-labelledby={titleId} fullWidth maxWidth="sm">
        <DialogTitle id={titleId}>{sent ? 'Thank you!' : 'Send feedback'}</DialogTitle>
        {sent ? (
          <>
            <DialogContent>
              <DialogContentText>
                We read every note, and suggestions like yours decide what we build next. You can send more any time from this button.
              </DialogContentText>
            </DialogContent>
            <DialogActions>
              <Button variant="contained" onClick={close} autoFocus>
                Close
              </Button>
            </DialogActions>
          </>
        ) : (
          <Box component="form" onSubmit={submit} noValidate>
            <DialogContent>
              <Stack spacing={3}>
                <DialogContentText>
                  How is {brand.name} working for you? Tell us what to add, what is missing, or what could be better.
                </DialogContentText>

                <Stack spacing={0.5}>
                  <Typography id={ratingLabelId} variant="label" color="text.secondary">
                    Your rating
                  </Typography>
                  <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center' }}>
                    <Rating
                      name="feedback-rating"
                      value={rating}
                      onChange={(_, v) => {
                        // Ignore anything but a whole number of stars (MUI can report NaN without layout).
                        if (v !== null && !Number.isFinite(v)) return;
                        setRating(v);
                        if (v) setNeedsRating(false);
                      }}
                      onChangeActive={(_, v) => setHover(Number.isFinite(v) ? v : -1)}
                      getLabelText={(v) => `${v} star${v === 1 ? '' : 's'}, ${RATINGS[v]}`}
                      size="large"
                      // Darker than MUI's amber so filled stars stand out against white (4:1).
                      sx={{ '& .MuiRating-iconFilled, & .MuiRating-iconHover': { color: 'accent.gold.line' } }}
                      slotProps={{ root: { 'aria-labelledby': ratingLabelId } as object }}
                    />
                    <Typography aria-hidden="true" color="text.secondary" sx={{ minWidth: 90 }}>
                      {RATINGS[hover !== -1 ? hover : (rating ?? 0)] ?? ''}
                    </Typography>
                  </Stack>
                  {needsRating && (
                    <Typography role="alert" variant="body2" color="error">
                      Choose a rating from 1 to 5 stars.
                    </Typography>
                  )}
                </Stack>

                <Stack spacing={0.75}>
                  <Typography id={kindLabelId} variant="label" color="text.secondary">
                    What is it about?
                  </Typography>
                  <ToggleButtonGroup
                    exclusive
                    size="small"
                    value={kind}
                    onChange={(_, v: FeedbackKind | null) => v && setKind(v)}
                    aria-labelledby={kindLabelId}
                    sx={{ flexWrap: 'wrap' }}
                  >
                    {KINDS.map((k) => (
                      <ToggleButton key={k.value} value={k.value} sx={{ textTransform: 'none', px: 1.5 }}>
                        {k.label}
                      </ToggleButton>
                    ))}
                  </ToggleButtonGroup>
                </Stack>

                <TextField
                  label={prompt}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  multiline
                  minRows={4}
                  maxRows={10}
                  slotProps={{ htmlInput: { maxLength: MAX_FEEDBACK } }}
                  helperText={message.length > MAX_FEEDBACK - 500 ? `${MAX_FEEDBACK - message.length} characters left` : ' '}
                />

                {error && <Alert severity="error">{error}</Alert>}
              </Stack>
            </DialogContent>
            <DialogActions>
              <Button onClick={close} disabled={busy}>
                Cancel
              </Button>
              <Button type="submit" variant="contained" loading={busy}>
                Send feedback
              </Button>
            </DialogActions>
          </Box>
        )}
      </Dialog>
    </>
  );
}
