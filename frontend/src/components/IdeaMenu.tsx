import MoreHorizIcon from '@mui/icons-material/MoreHoriz';
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle, IconButton, Menu, MenuItem, Tooltip } from '@mui/material';
import { useId, useState } from 'react';
import type { Idea } from '../lib/types';

interface Props {
  idea: Idea;
  onDelete: () => Promise<void>;
}

/** The idea's ⋯ menu: deleting the whole idea, after a confirmation. */
export function IdeaMenu({ idea, onDelete }: Props) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const titleId = useId();
  const textId = useId();
  const name = idea.title.trim() || 'Untitled idea';

  const close = () => {
    if (busy) return;
    setConfirming(false);
    setError(null);
  };

  const confirm = async () => {
    setBusy(true);
    setError(null);
    try {
      await onDelete();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete this idea.');
      setBusy(false);
    }
  };

  return (
    <>
      <Tooltip title="Idea options">
        <IconButton aria-label="Idea options" aria-haspopup="menu" aria-expanded={anchor ? true : undefined} onClick={(e) => setAnchor(e.currentTarget)}>
          <MoreHorizIcon />
        </IconButton>
      </Tooltip>
      <Menu anchorEl={anchor} open={Boolean(anchor)} onClose={() => setAnchor(null)}>
        <MenuItem
          onClick={() => {
            setAnchor(null);
            setConfirming(true);
          }}
          sx={{ color: 'error.main' }}
        >
          Delete idea…
        </MenuItem>
      </Menu>
      <Dialog open={confirming} onClose={close} aria-labelledby={titleId} aria-describedby={textId}>
        <DialogTitle id={titleId}>Delete “{name}”?</DialogTitle>
        <DialogContent>
          <DialogContentText id={textId}>Everything on its desk, its notes and its timeline will be deleted. This cannot be undone.</DialogContentText>
          {error && (
            <Alert severity="error" sx={{ mt: 2 }}>
              {error}
            </Alert>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={close} disabled={busy}>
            Cancel
          </Button>
          <Button color="error" variant="contained" onClick={() => void confirm()} loading={busy}>
            Delete idea
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
