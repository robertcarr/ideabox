import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import PublicIcon from '@mui/icons-material/Public';
import { Box, Button, CircularProgress, InputBase, Link, Stack, TextField, Typography } from '@mui/material';
import { useState, type FormEvent } from 'react';
import { useLinkSnapshot } from '../../hooks/useLinkSnapshot';
import { domainOf, normalizeUrl } from '../../lib/links';
import type { LinkItem } from '../../lib/types';
import { visuallyHidden } from '../../theme/a11y';
import { HoverPreview } from './HoverPreview';
import type { OnItemChange } from './ItemBodies';

function AddressForm({ initial, onSave, onCancel }: { initial: string; onSave: (url: string) => void; onCancel?: () => void }) {
  const [draft, setDraft] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const url = normalizeUrl(draft);
    if (!url) {
      setError('Enter a website address, like example.com or https://example.com/page.');
      return;
    }
    onSave(url);
  };
  return (
    <Stack component="form" spacing={1} onSubmit={submit} noValidate>
      <TextField
        label="Website address"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        size="small"
        fullWidth
        autoFocus
        error={Boolean(error)}
        helperText={error ?? ' '}
        slotProps={{ htmlInput: { inputMode: 'url', autoComplete: 'url', spellCheck: false }, formHelperText: { role: error ? 'alert' : undefined } }}
      />
      <Stack direction="row" spacing={1}>
        <Button type="submit" variant="contained" size="small">
          Add link
        </Button>
        {onCancel && (
          <Button size="small" color="inherit" onClick={onCancel}>
            Cancel
          </Button>
        )}
      </Stack>
    </Stack>
  );
}

function Snapshot({ url, snap }: { url: string; snap: ReturnType<typeof useLinkSnapshot> }) {
  const domain = domainOf(url);
  return (
    <Box sx={{ position: 'relative', width: '100%', aspectRatio: '16 / 10', bgcolor: 'desk.imageTint', borderRadius: 1, overflow: 'hidden' }}>
      {snap.src && (
        <Box
          component="img"
          src={snap.src}
          alt={`Snapshot of ${domain}`}
          onLoad={snap.onLoad}
          onError={snap.onError}
          loading="lazy"
          referrerPolicy="no-referrer"
          draggable={false}
          sx={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'top', opacity: snap.status === 'ready' ? 1 : 0 }}
        />
      )}
      {snap.status !== 'ready' && (
        <Stack spacing={1} sx={{ position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center', color: 'text.secondary', px: 2, textAlign: 'center' }}>
          {snap.status === 'loading' ? <CircularProgress size={24} aria-label="Loading snapshot" /> : <PublicIcon fontSize="large" aria-hidden="true" />}
          <Typography variant="body2" sx={{ fontWeight: 600, wordBreak: 'break-all' }}>
            {domain}
          </Typography>
          {snap.status === 'loading' && <Typography variant="body2">Taking a snapshot…</Typography>}
        </Stack>
      )}
    </Box>
  );
}

/** The snapshot as a link to the page; hovering it (or focusing it) shows the snapshot larger. */
function SnapshotLink({ url, label }: { url: string; label: string }) {
  const snap = useLinkSnapshot(url);
  return (
    <HoverPreview src={snap.status === 'ready' ? (snap.src ?? undefined) : undefined}>
      <Link href={url} target="_blank" rel="noopener noreferrer" aria-label={label} sx={{ display: 'block', borderRadius: 1, '&:hover img': { filter: 'brightness(0.95)' } }}>
        <Snapshot url={url} snap={snap} />
      </Link>
    </HoverPreview>
  );
}

/** A website: a small snapshot that opens the page in a new tab. */
export function LinkBody({ item, onChange }: { item: LinkItem; onChange: OnItemChange }) {
  const [editing, setEditing] = useState(!item.url);

  if (editing || !item.url) {
    return (
      <AddressForm
        initial={item.url}
        onCancel={item.url ? () => setEditing(false) : undefined}
        onSave={(url) => {
          onChange({ url });
          setEditing(false);
        }}
      />
    );
  }

  const domain = domainOf(item.url);
  return (
    <Stack spacing={1}>
      <SnapshotLink url={item.url} label={`Open ${item.title || domain} in a new tab`} />
      <InputBase
        value={item.title}
        onChange={(e) => onChange({ title: e.target.value }, { debounce: true })}
        placeholder={domain}
        slotProps={{ input: { 'aria-label': 'Link title' } }}
        sx={{ typography: 'h3', width: '100%', '& input': { p: 0 } }}
      />
      <Typography variant="body2" color="text.secondary" noWrap title={item.url}>
        {item.url.replace(/^https?:\/\//, '')}
      </Typography>
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
        <Button component="a" href={item.url} target="_blank" rel="noopener noreferrer" size="small" variant="outlined" endIcon={<OpenInNewIcon fontSize="small" aria-hidden="true" />}>
          Open
          <Box component="span" sx={visuallyHidden}>
            {` ${domain} (opens in a new tab)`}
          </Box>
        </Button>
        <Button size="small" color="inherit" onClick={() => setEditing(true)}>
          Change address
        </Button>
      </Stack>
    </Stack>
  );
}
