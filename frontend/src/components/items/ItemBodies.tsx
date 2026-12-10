import AddIcon from '@mui/icons-material/Add';
import CloseIcon from '@mui/icons-material/Close';
import RemoveIcon from '@mui/icons-material/Remove';
import { Box, Button, Checkbox, IconButton, InputBase, LinearProgress, Stack, Typography } from '@mui/material';
import { useId, useRef } from 'react';
import { newId } from '../../lib/api';
import type { DeskItemPatch, GoalItem, ImageItem, NoteItem, ReminderItem, StickyItem, TodosItem } from '../../lib/types';
import { HoverPreview } from './HoverPreview';
import { RichTextEditor } from './RichTextEditor';

export type OnItemChange = (patch: DeskItemPatch, options?: { debounce?: boolean }) => void;

const fieldSx = {
  width: '100%',
  '& input, & textarea': { p: 0 },
  borderRadius: 1,
  '&.Mui-focused': { outline: 2, outlineColor: 'primary.main', outlineOffset: 2 },
} as const;

export function NoteBody({ item, onChange }: { item: NoteItem; onChange: OnItemChange }) {
  return (
    <Stack spacing={1}>
      <InputBase
        value={item.title}
        onChange={(e) => onChange({ title: e.target.value }, { debounce: true })}
        placeholder="Untitled note"
        slotProps={{ input: { 'aria-label': 'Note title' } }}
        sx={{ ...fieldSx, typography: 'h2' }}
      />
      <RichTextEditor html={item.html} label="Note text" onChange={(html) => onChange({ html }, { debounce: true })} />
    </Stack>
  );
}

export function StickyBody({ item, onChange }: { item: StickyItem; onChange: OnItemChange }) {
  return (
    <InputBase
      value={item.text}
      onChange={(e) => onChange({ text: e.target.value }, { debounce: true })}
      multiline
      minRows={4}
      placeholder="Write something"
      slotProps={{ input: { 'aria-label': 'Sticky note text' } }}
      sx={{ ...fieldSx, typography: 'handwriting' }}
    />
  );
}

export function ImageBody({ item, onChange }: { item: ImageItem; onChange: OnItemChange }) {
  const altId = useId();
  return (
    <Stack spacing={1}>
      <HoverPreview src={item.src}>
        <Box
          // Focusable so keyboard users can open the larger view too.
          tabIndex={0}
          sx={{
            width: '100%',
            aspectRatio: `${item.naturalWidth} / ${item.naturalHeight}`,
            bgcolor: 'desk.imageTint',
            overflow: 'hidden',
            '&:focus-visible': { outline: 2, outlineColor: 'primary.main', outlineOffset: 2 },
          }}
        >
          <Box component="img" src={item.src} alt={item.alt} draggable={false} sx={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
        </Box>
      </HoverPreview>
      <InputBase
        value={item.caption}
        onChange={(e) => onChange({ caption: e.target.value }, { debounce: true })}
        placeholder="Add a caption"
        slotProps={{ input: { 'aria-label': 'Caption' } }}
        sx={{ ...fieldSx, typography: 'handwriting', fontSize: '1.25rem' }}
      />
      <Stack spacing={0.25}>
        <Typography component="label" htmlFor={altId} variant="label" color="text.secondary">
          Description for screen readers
        </Typography>
        <InputBase
          id={altId}
          value={item.alt}
          onChange={(e) => onChange({ alt: e.target.value }, { debounce: true })}
          sx={{ ...fieldSx, typography: 'body2' }}
        />
      </Stack>
    </Stack>
  );
}

export function TodosBody({ item, onChange }: { item: TodosItem; onChange: OnItemChange }) {
  const listRef = useRef<HTMLUListElement>(null);
  const setTodos = (todos: TodosItem['todos'], debounce = false) => onChange({ todos }, { debounce });

  const addTodo = () => {
    setTodos([...item.todos, { id: newId('todo'), text: '', done: false }]);
    // Focus the new row once it renders.
    requestAnimationFrame(() => {
      const inputs = listRef.current?.querySelectorAll<HTMLTextAreaElement>('[data-todo-text]');
      inputs?.[inputs.length - 1]?.focus();
    });
  };

  return (
    <Stack spacing={0.5}>
      <InputBase
        value={item.title}
        onChange={(e) => onChange({ title: e.target.value }, { debounce: true })}
        placeholder="To-dos"
        slotProps={{ input: { 'aria-label': 'List title' } }}
        sx={{ ...fieldSx, typography: 'h3' }}
      />
      {item.todos.length === 0 && (
        <Typography variant="body2" color="text.secondary">
          Nothing to do yet.
        </Typography>
      )}
      <Box component="ul" ref={listRef} sx={{ listStyle: 'none', m: 0, p: 0 }}>
        {item.todos.map((todo) => (
          <Stack component="li" key={todo.id} direction="row" spacing={0.5} sx={{ alignItems: 'center', minHeight: 44 }}>
            <Checkbox
              checked={todo.done}
              onChange={() => setTodos(item.todos.map((t) => (t.id === todo.id ? { ...t, done: !t.done } : t)))}
              slotProps={{ input: { 'aria-label': `Done: ${todo.text || 'untitled to-do'}` } }}
              sx={{ p: 1.25 }}
            />
            <InputBase
              value={todo.text}
              onChange={(e) =>
                setTodos(
                  item.todos.map((t) => (t.id === todo.id ? { ...t, text: e.target.value } : t)),
                  true,
                )
              }
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addTodo();
                }
              }}
              placeholder="New to-do"
              // Long to-dos wrap instead of being cut off (Enter still adds the next one).
              multiline
              slotProps={{ input: { 'aria-label': 'To-do text', 'data-todo-text': true } as object }}
              sx={{
                ...fieldSx,
                flex: 1,
                typography: 'body1',
                textDecoration: todo.done ? 'line-through' : 'none',
                color: todo.done ? 'text.secondary' : 'text.primary',
              }}
            />
            <InputBase
              type="date"
              value={todo.due ?? ''}
              onChange={(e) =>
                setTodos(item.todos.map((t) => (t.id === todo.id ? { ...t, due: e.target.value || undefined } : t)))
              }
              slotProps={{ input: { 'aria-label': `Due date for ${todo.text || 'to-do'}` } }}
              sx={{ ...fieldSx, width: 112, typography: 'body2', color: 'text.secondary' }}
            />
            <IconButton
              aria-label={`Remove ${todo.text || 'to-do'}`}
              size="small"
              onClick={() => setTodos(item.todos.filter((t) => t.id !== todo.id))}
              sx={{ color: 'text.secondary' }}
            >
              <CloseIcon fontSize="small" />
            </IconButton>
          </Stack>
        ))}
      </Box>
      <Button startIcon={<AddIcon />} onClick={addTodo} sx={{ alignSelf: 'flex-start' }}>
        Add to-do
      </Button>
    </Stack>
  );
}

export function GoalBody({ item, onChange }: { item: GoalItem; onChange: OnItemChange }) {
  const pct = item.total > 0 ? Math.round((item.done / item.total) * 100) : 0;
  const setDone = (done: number) => onChange({ done: Math.min(Math.max(0, done), item.total) });
  const setTotal = (total: number) => {
    const t = Math.max(1, total);
    onChange({ total: t, done: Math.min(item.done, t) });
  };
  return (
    <Stack spacing={1.25}>
      <InputBase
        value={item.title}
        onChange={(e) => onChange({ title: e.target.value }, { debounce: true })}
        placeholder="Name this goal"
        slotProps={{ input: { 'aria-label': 'Goal' } }}
        sx={{ ...fieldSx, typography: 'h3' }}
      />
      <LinearProgress
        variant="determinate"
        value={pct}
        aria-label={`${item.title || 'Goal'} progress`}
        sx={{ height: 8, borderRadius: 1, bgcolor: 'desk.main' }}
      />
      <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center' }}>
        <IconButton aria-label="One step fewer done" size="small" onClick={() => setDone(item.done - 1)} disabled={item.done <= 0}>
          <RemoveIcon fontSize="small" />
        </IconButton>
        <Typography variant="body1" aria-live="polite" sx={{ minWidth: 96, textAlign: 'center' }}>
          {item.done} of {item.total} steps
        </Typography>
        <IconButton aria-label="One more step done" size="small" onClick={() => setDone(item.done + 1)} disabled={item.done >= item.total}>
          <AddIcon fontSize="small" />
        </IconButton>
        <Box sx={{ flex: 1 }} />
        <Button size="small" color="inherit" onClick={() => setTotal(item.total + 1)}>
          Add step
        </Button>
      </Stack>
    </Stack>
  );
}

/** Converts an ISO time to the value a datetime-local input expects (local time, no zone). */
function toLocalInput(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const off = d.getTimezoneOffset() * 60_000;
  return new Date(d.getTime() - off).toISOString().slice(0, 16);
}

export function ReminderBody({ item, onChange }: { item: ReminderItem; onChange: OnItemChange }) {
  const whenId = useId();
  return (
    <Stack spacing={1}>
      <InputBase
        value={item.text}
        onChange={(e) => onChange({ text: e.target.value }, { debounce: true })}
        placeholder="Remind me to…"
        slotProps={{ input: { 'aria-label': 'Reminder' } }}
        sx={{ ...fieldSx, typography: 'h3' }}
      />
      <Stack spacing={0.25}>
        <Typography component="label" htmlFor={whenId} variant="label" color="text.secondary">
          When
        </Typography>
        <InputBase
          id={whenId}
          type="datetime-local"
          value={toLocalInput(item.at)}
          onChange={(e) => {
            const d = new Date(e.target.value);
            if (!Number.isNaN(d.getTime())) onChange({ at: d.toISOString() });
          }}
          sx={{ ...fieldSx, typography: 'body1', color: 'text.secondary' }}
        />
      </Stack>
    </Stack>
  );
}
