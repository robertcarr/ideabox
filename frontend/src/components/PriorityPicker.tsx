import { Box, Stack, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import { useId } from 'react';
import type { Priority } from '../lib/types';

export const PRIORITIES: { value: Priority; label: string }[] = [
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
];

const Dot = ({ priority }: { priority: Priority }) => (
  <Box component="span" aria-hidden="true" sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: `priority.${priority}`, flexShrink: 0 }} />
);

/** Low / Medium / High. Choosing the selected one again clears the priority. */
export function PriorityPicker({ value, onChange }: { value: Priority | undefined; onChange: (p: Priority | undefined) => void }) {
  const labelId = useId();
  return (
    <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
      <Typography id={labelId} variant="label" color="text.secondary">
        Priority
      </Typography>
      <ToggleButtonGroup
        exclusive
        size="small"
        value={value ?? null}
        onChange={(_, next: Priority | null) => onChange(next ?? undefined)}
        aria-labelledby={labelId}
      >
        {PRIORITIES.map((p) => (
          <ToggleButton
            key={p.value}
            value={p.value}
            sx={{
              gap: 0.75,
              px: 1.25,
              py: 0.25,
              textTransform: 'none',
              color: 'text.secondary',
              bgcolor: 'background.paper',
              '&.Mui-selected, &.Mui-selected:hover': { color: `priority.${p.value}`, fontWeight: 700, bgcolor: 'background.paper', borderColor: `priority.${p.value}` },
            }}
          >
            <Dot priority={p.value} />
            {p.label}
          </ToggleButton>
        ))}
      </ToggleButtonGroup>
    </Stack>
  );
}

/** A compact, read-only "High priority" label. */
export function PriorityBadge({ priority }: { priority: Priority }) {
  const label = PRIORITIES.find((p) => p.value === priority)!.label;
  return (
    <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center', color: `priority.${priority}` }}>
      <Dot priority={priority} />
      <Typography variant="body2" sx={{ fontWeight: 600, color: 'inherit' }}>
        {label} priority
      </Typography>
    </Stack>
  );
}
