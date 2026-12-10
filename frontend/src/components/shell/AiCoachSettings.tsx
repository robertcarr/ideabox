import { Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle, Stack, TextField } from '@mui/material';
import { useEffect, useId, useState, type FormEvent } from 'react';
import { brand } from '../../config/brand';
import { useDataApi } from '../../hooks/dataApi';
import { MAX_AI_PROFILE } from '../../lib/api';
import { LoadingState } from '../StateViews';

const PLACEHOLDER = [
  'For example:',
  '- I am a first-time founder with a full-time job, so I work on this in the evenings.',
  '- I am good at engineering and new to marketing and sales.',
  '- My goal is ten paying customers by summer.',
  '- I like short, direct answers with one next step.',
].join('\n');

/**
 * The person's own prompt for the AI coach. It is added to every AI request after the app's
 * coach prompt (the leader prompt), so the help fits how they work and what they want.
 */
export function AiCoachSettings({ open, onClose }: { open: boolean; onClose: () => void }) {
  const api = useDataApi();
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [prompt, setPrompt] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const titleId = useId();
  const textId = useId();

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setStatus('loading');
    setError(null);
    api
      .getAiProfile()
      .then((p) => {
        if (cancelled) return;
        setPrompt(p.prompt);
        setStatus('ready');
      })
      .catch((err: Error) => {
        if (cancelled) return;
        setError(err.message);
        setStatus('error');
      });
    return () => {
      cancelled = true;
    };
  }, [api, open]);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.saveAiProfile(prompt);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Your settings could not be saved. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onClose={busy ? undefined : onClose} aria-labelledby={titleId} aria-describedby={textId} fullWidth maxWidth="sm">
      <DialogTitle id={titleId}>AI coach settings</DialogTitle>
      <Box component="form" onSubmit={save} noValidate>
        <DialogContent>
          <Stack spacing={2.5}>
            <DialogContentText id={textId}>
              {brand.name}'s AI is a business coach. Tell it about yourself so its help fits you: how you like to work, what you are good at, what
              you need help with, and what you want to achieve. It reads this with every question; only you and the AI see it.
            </DialogContentText>
            {status === 'loading' && <LoadingState label="Loading your settings" rows={2} />}
            {status !== 'loading' && (
              <TextField
                label="About you and your goals"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder={PLACEHOLDER}
                multiline
                minRows={6}
                maxRows={14}
                disabled={status === 'error'}
                slotProps={{ htmlInput: { maxLength: MAX_AI_PROFILE } }}
                helperText={`${prompt.length} / ${MAX_AI_PROFILE} characters`}
              />
            )}
            {error && <Alert severity="error">{error}</Alert>}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" variant="contained" loading={busy} disabled={status !== 'ready'}>
            Save
          </Button>
        </DialogActions>
      </Box>
    </Dialog>
  );
}
