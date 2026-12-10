import AddIcon from '@mui/icons-material/Add';
import { Box, Button, Chip, InputBase, Stack, Tab, Tabs, TextField } from '@mui/material';
import { useMemo, useState, type FormEvent } from 'react';
import { useDesk } from '../hooks/useDesk';
import { WorkspaceContext, type Workspace } from '../hooks/workspace';
import type { ID, Idea, IdeaPatch } from '../lib/types';
import { MAX_IDEA_DESCRIPTION } from '../theme/tokens';
import { IdeaTimeline } from './IdeaTimeline';
import { PriorityPicker } from './PriorityPicker';
import { DeskView } from './desk/DeskView';
import { IdeaMenu } from './IdeaMenu';
import { NotesView } from './NotesView';
import { TimelineView } from './TimelineView';

type View = 'desk' | 'notes' | 'timeline';

interface Props {
  idea: Idea;
  onUpdate: (id: ID, patch: IdeaPatch) => void;
  onDelete: (id: ID) => Promise<void>;
}

function normalizeTag(raw: string) {
  return raw.trim().toLowerCase().replace(/^#/, '').replace(/\s+/g, '-').slice(0, 32);
}

function TagEditor({ tags, onChange }: { tags: string[]; onChange: (tags: string[]) => void }) {
  const [adding, setAdding] = useState(false);
  const [value, setValue] = useState('');

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const tag = normalizeTag(value);
    if (tag && !tags.includes(tag)) onChange([...tags, tag]);
    setValue('');
    setAdding(false);
  };

  return (
    <Stack direction="row" spacing={1} useFlexGap component="ul" aria-label="Tags" sx={{ flexWrap: 'wrap', alignItems: 'center', listStyle: 'none', m: 0, p: 0 }}>
      {tags.map((tag) => (
        <li key={tag}>
          <Chip
            label={tag}
            variant="outlined"
            onDelete={() => onChange(tags.filter((t) => t !== tag))}
            slotProps={{ root: { 'aria-label': `Tag ${tag}. Press Delete to remove.` } as object }}
            sx={{ bgcolor: 'background.paper', borderRadius: 1.5 }}
          />
        </li>
      ))}
      <li>
        {adding ? (
          <Box component="form" onSubmit={submit}>
            <TextField
              label="New tag"
              size="small"
              value={value}
              autoFocus
              onChange={(e) => setValue(e.target.value)}
              onBlur={() => {
                if (!value.trim()) setAdding(false);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setAdding(false);
              }}
              sx={{ width: 160 }}
            />
          </Box>
        ) : (
          <Button size="small" startIcon={<AddIcon />} onClick={() => setAdding(true)}>
            Tag
          </Button>
        )}
      </li>
    </Stack>
  );
}

/** One idea's tab: header, tags, and the Desk, Notes or Timeline view. */
export function IdeaView({ idea, onUpdate, onDelete }: Props) {
  const desk = useDesk(idea.id);
  const [view, setView] = useState<View>('desk');
  const { items, addItem } = desk;
  const workspace = useMemo<Workspace>(() => ({ idea, items, addItem }), [idea, items, addItem]);

  const addTags = (tags: string[]) => onUpdate(idea.id, { tags: Array.from(new Set([...idea.tags, ...tags])) });

  return (
    <Box sx={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
      <Stack direction="row" spacing={2} useFlexGap sx={{ flexWrap: 'wrap', alignItems: 'center', px: 3, py: 1.5 }}>
        <Stack sx={{ minWidth: 200, maxWidth: 560, flex: '1 1 320px' }}>
          <InputBase
            value={idea.title}
            onChange={(e) => onUpdate(idea.id, { title: e.target.value })}
            slotProps={{ input: { 'aria-label': 'Idea title' } }}
            sx={{ typography: 'h1', '& input': { p: 0.5 }, '&.Mui-focused': { outline: 2, outlineColor: 'primary.main', borderRadius: 1 } }}
          />
          <InputBase
            value={idea.description ?? ''}
            onChange={(e) => onUpdate(idea.id, { description: e.target.value })}
            placeholder="Add a short description"
            multiline
            maxRows={3}
            slotProps={{ input: { 'aria-label': 'Idea description', maxLength: MAX_IDEA_DESCRIPTION } }}
            sx={{
              typography: 'body2',
              color: 'text.secondary',
              px: 0.5,
              '& textarea::placeholder': { color: 'text.secondary', opacity: 1, fontStyle: 'italic' },
              '&.Mui-focused': { outline: 2, outlineColor: 'primary.main', borderRadius: 1 },
            }}
          />
        </Stack>
        <Stack spacing={1} sx={{ flex: '999 1 280px', minWidth: 0 }}>
          <PriorityPicker value={idea.priority} onChange={(priority) => onUpdate(idea.id, { priority })} />
          <IdeaTimeline createdAt={idea.createdAt} targetDate={idea.targetDate} onTargetChange={(targetDate) => onUpdate(idea.id, { targetDate })} />
          <TagEditor tags={idea.tags} onChange={(tags) => onUpdate(idea.id, { tags })} />
        </Stack>
        <Tabs
          value={view}
          onChange={(_, v: View) => setView(v)}
          aria-label="Idea views"
          sx={{ minHeight: 44, '& .MuiTabs-indicator': { display: 'none' } }}
        >
          {(['desk', 'notes', 'timeline'] as const).map((v) => (
            <Tab
              key={v}
              value={v}
              label={v[0].toUpperCase() + v.slice(1)}
              sx={{
                borderRadius: 1,
                color: 'text.primary',
                '&.Mui-selected': { bgcolor: 'chrome.main', color: 'chrome.text', fontWeight: 600 },
              }}
            />
          ))}
        </Tabs>
        <IdeaMenu idea={idea} onDelete={() => onDelete(idea.id)} />
      </Stack>

      <WorkspaceContext.Provider value={workspace}>
        {view === 'desk' && <DeskView idea={idea} desk={desk} onAddTags={addTags} />}
        {view === 'notes' && <NotesView desk={desk} />}
        {view === 'timeline' && <TimelineView desk={desk} />}
      </WorkspaceContext.Provider>
    </Box>
  );
}
