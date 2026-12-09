import { Box, Button, InputBase, Paper, Stack } from '@mui/material';
import type { UseDesk } from '../hooks/useDesk';
import { newItemOf } from '../lib/defaults';
import type { NoteItem } from '../lib/types';
import { itemLabel } from '../lib/labels';
import { AnalyzeItemButton } from './assistant/AnalyzeItemButton';
import { RichTextEditor } from './items/RichTextEditor';
import { EmptyState, ErrorState, LoadingState } from './StateViews';

/** The same notes as on the desk, as a readable document. */
export function NotesView({ desk }: { desk: UseDesk }) {
  const notes = desk.items.filter((i): i is NoteItem => i.kind === 'note' && !i.pending);

  return (
    <Box sx={{ flex: 1, overflow: 'auto', borderTop: 1, borderColor: 'desk.line', px: 3, py: 3 }}>
      <Stack spacing={3} sx={{ maxWidth: 760, mx: 'auto' }}>
        {desk.status === 'loading' && <LoadingState label="Loading notes" rows={2} height={200} />}
        {desk.status === 'error' && <ErrorState message={desk.error ?? 'Could not load notes.'} onRetry={desk.reload} />}
        {desk.status === 'ready' && notes.length === 0 && (
          <EmptyState title="No notes yet">Notes you add on the desk show up here as one document.</EmptyState>
        )}
        {notes.map((note) => (
          <Paper key={note.id} variant="outlined" component="article" aria-label={note.title || 'Untitled note'} sx={{ p: 3 }}>
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mb: 1 }}>
              <InputBase
                value={note.title}
                onChange={(e) => desk.updateItem(note.id, { title: e.target.value }, { debounce: true })}
                placeholder="Untitled note"
                slotProps={{ input: { 'aria-label': 'Note title' } }}
                sx={{ flex: 1, typography: 'h2' }}
              />
              <AnalyzeItemButton item={note} label={itemLabel(note)} />
            </Stack>
            <RichTextEditor html={note.html} label="Note text" roomy onChange={(html) => desk.updateItem(note.id, { html }, { debounce: true })} />
          </Paper>
        ))}
        {desk.status === 'ready' && (
          <Button variant="outlined" onClick={() => desk.addItem(newItemOf('note'))} sx={{ alignSelf: 'flex-start' }}>
            New note
          </Button>
        )}
      </Stack>
    </Box>
  );
}
