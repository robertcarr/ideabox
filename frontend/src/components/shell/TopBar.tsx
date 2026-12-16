import AddIcon from '@mui/icons-material/Add';
import HomeIcon from '@mui/icons-material/HomeOutlined';
import {
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  Stack,
  Tab,
  Tabs,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import { useState, type FormEvent } from 'react';
import type { ID, Idea } from '../../lib/types';
import { radii } from '../../theme/tokens';
import { AccountMenu } from './AccountMenu';
import { brand } from '../../config/brand';
import { build, buildLabel, builtAtText } from '../../config/build';

export const HOME = 'home';

interface Props {
  ideas: Idea[];
  /** The selected tab, or false while nothing is selectable yet. */
  active: ID | false;
  onSelect: (id: ID) => void;
  onCreate: (title: string) => Promise<void>;
}

function NewIdeaDialog({ open, onClose, onCreate }: { open: boolean; onClose: () => void; onCreate: (title: string) => Promise<void> }) {
  const [title, setTitle] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Give the idea a name.');
      return;
    }
    setSaving(true);
    try {
      await onCreate(title);
      setTitle('');
      setError(null);
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="xs">
      <Box component="form" onSubmit={submit} noValidate>
        <DialogTitle>New idea</DialogTitle>
        <DialogContent>
          <TextField
            label="Idea name"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            autoFocus
            fullWidth
            error={Boolean(error)}
            helperText={error ?? ' '}
            slotProps={{ formHelperText: { role: error ? 'alert' : undefined } }}
            sx={{ mt: 1 }}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose} color="inherit">
            Cancel
          </Button>
          <Button type="submit" variant="contained" disabled={saving}>
            Create
          </Button>
        </DialogActions>
      </Box>
    </Dialog>
  );
}

/** App header: brand, a tab per idea, and the new-idea button. */
export function TopBar({ ideas, active, onSelect, onCreate }: Props) {
  const [creating, setCreating] = useState(false);

  const tabSx = {
    minHeight: 44,
    color: 'chrome.textMuted',
    borderRadius: `${radii.md}px ${radii.md}px 0 0`,
    '&.Mui-selected': { bgcolor: 'desk.main', color: 'text.primary', fontWeight: 600 },
  };

  return (
    <Box component="header" sx={{ bgcolor: 'chrome.main', color: 'chrome.text' }}>
      <Stack direction="row" spacing={2} sx={{ alignItems: 'flex-end', px: 3, pt: 1 }}>
        <Stack direction="row" spacing={1} sx={{ alignItems: 'baseline', pb: 1.25 }}>
          <Typography component="p" variant="h3" sx={{ fontWeight: 700, whiteSpace: 'nowrap' }}>
            {brand.name}
          </Typography>
          {/* Which build is running, kept quiet; the build time shows on hover. */}
          <Typography
            component="p"
            title={builtAtText() || undefined}
            aria-label={`Version ${build.version}, build ${build.id}`}
            sx={{ fontSize: 11, color: 'chrome.textMuted', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}
          >
            {buildLabel}
          </Typography>
        </Stack>
        <Tabs
          value={active}
          onChange={(_, id: ID) => onSelect(id)}
          variant="scrollable"
          scrollButtons="auto"
          aria-label="Ideas"
          data-tour="idea-tabs"
          sx={{ flex: 1, minHeight: 44, '& .MuiTabs-indicator': { display: 'none' }, '& .MuiTabs-scrollButtons': { color: 'chrome.text' } }}
        >
          <Tab value={HOME} label="Home" icon={<HomeIcon fontSize="small" />} iconPosition="start" sx={tabSx} />
          {ideas.map((idea) => (
            <Tab
              key={idea.id}
              value={idea.id}
              label={idea.title || 'Untitled idea'}
              iconPosition="start"
              icon={<Box aria-hidden="true" sx={{ width: 10, height: 10, borderRadius: '50%', bgcolor: `idea.${idea.color}` }} />}
              sx={tabSx}
            />
          ))}
        </Tabs>
        <Tooltip title="New idea">
          <IconButton aria-label="New idea" onClick={() => setCreating(true)} sx={{ color: 'chrome.text', mb: 0.5 }}>
            <AddIcon />
          </IconButton>
        </Tooltip>
        <AccountMenu />
      </Stack>
      <NewIdeaDialog open={creating} onClose={() => setCreating(false)} onCreate={onCreate} />
    </Box>
  );
}
