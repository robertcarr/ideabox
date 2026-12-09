import AddIcon from '@mui/icons-material/Add';
import CloseIcon from '@mui/icons-material/Close';
import ThumbDownIcon from '@mui/icons-material/ThumbDownOutlined';
import ThumbUpIcon from '@mui/icons-material/ThumbUpOutlined';
import { Box, Button, IconButton, InputBase, Stack, Typography } from '@mui/material';
import type { ReactNode } from 'react';
import type { ItemBodyProps } from '../types';
import './types';

function Column({ title, icon, values, onChange }: { title: 'Pros' | 'Cons'; icon: ReactNode; values: string[]; onChange: (values: string[]) => void }) {
  return (
    <Stack spacing={0.5} sx={{ flex: 1, minWidth: 0 }}>
      <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center', color: 'text.secondary' }}>
        <Box aria-hidden="true" sx={{ display: 'flex' }}>
          {icon}
        </Box>
        <Typography variant="label">{title}</Typography>
      </Stack>
      <Box component="ul" aria-label={title} sx={{ listStyle: 'none', m: 0, p: 0 }}>
        {values.map((v, n) => (
          <Stack component="li" key={n} direction="row" sx={{ alignItems: 'flex-start', minHeight: 36, py: 0.5 }}>
            <InputBase
              value={v}
              onChange={(e) => onChange(values.map((x, i) => (i === n ? e.target.value : x)))}
              placeholder={title === 'Pros' ? 'A reason for' : 'A reason against'}
              // Reasons wrap rather than scroll out of sight.
              multiline
              slotProps={{ input: { 'aria-label': `${title.slice(0, -1)} ${n + 1}` } }}
              sx={{ flex: 1, typography: 'body1', '&.Mui-focused': { outline: 2, outlineColor: 'primary.main', borderRadius: 1 } }}
            />
            <IconButton size="small" aria-label={`Remove ${title.slice(0, -1).toLowerCase()} ${n + 1}`} onClick={() => onChange(values.filter((_, i) => i !== n))} sx={{ color: 'text.secondary' }}>
              <CloseIcon fontSize="small" />
            </IconButton>
          </Stack>
        ))}
      </Box>
      <Button size="small" startIcon={<AddIcon />} onClick={() => onChange([...values, ''])} sx={{ alignSelf: 'flex-start' }}>
        {title === 'Pros' ? 'Add pro' : 'Add con'}
      </Button>
    </Stack>
  );
}

export function ProsConsBody({ item, onChange }: ItemBodyProps<'proscons'>) {
  return (
    <Stack spacing={1}>
      <InputBase
        value={item.title}
        onChange={(e) => onChange({ title: e.target.value }, { debounce: true })}
        placeholder="What are you deciding?"
        slotProps={{ input: { 'aria-label': 'Decision' } }}
        sx={{ typography: 'h3', width: '100%', '& input': { p: 0 } }}
      />
      <Stack direction="row" spacing={2}>
        <Column title="Pros" icon={<ThumbUpIcon fontSize="small" />} values={item.pros} onChange={(pros) => onChange({ pros }, { debounce: true })} />
        <Column title="Cons" icon={<ThumbDownIcon fontSize="small" />} values={item.cons} onChange={(cons) => onChange({ cons }, { debounce: true })} />
      </Stack>
    </Stack>
  );
}
