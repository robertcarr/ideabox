import CloseIcon from '@mui/icons-material/Close';
import OnTrackIcon from '@mui/icons-material/CheckCircleOutlined';
import OverdueIcon from '@mui/icons-material/ErrorOutlineOutlined';
import GettingCloseIcon from '@mui/icons-material/ScheduleOutlined';
import DueSoonIcon from '@mui/icons-material/WarningAmberOutlined';
import { Box, IconButton, InputBase, LinearProgress, Stack, Tooltip, Typography, type SvgIconProps } from '@mui/material';
import { useId, type ComponentType } from 'react';
import { daysLeftText, localDay, timeline } from '../lib/timeline';
import { targetStatus, type TargetStatus } from '../theme/tokens';

const ICONS: Record<TargetStatus, ComponentType<SvgIconProps>> = {
  onTrack: OnTrackIcon,
  gettingClose: GettingCloseIcon,
  dueSoon: DueSoonIcon,
  overdue: OverdueIcon,
};

const dateFmt = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

/**
 * When the idea started, when it should be done, and how close that is: a bar of the time used
 * that turns from green to amber, orange and red, with the days left and a word for the state.
 */
export function IdeaTimeline({
  createdAt,
  targetDate,
  onTargetChange,
  now,
}: {
  createdAt: string;
  targetDate?: string;
  onTargetChange: (date: string | undefined) => void;
  /** For tests; today otherwise. */
  now?: Date;
}) {
  const targetId = useId();
  const t = targetDate ? timeline(createdAt, targetDate, now) : null;
  const status = t ? targetStatus[t.status] : null;
  const Icon = t ? ICONS[t.status] : null;
  const started = dateFmt.format(localDay(createdAt));

  return (
    <Stack direction="row" spacing={2} useFlexGap sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
      <Stack direction="row" spacing={1} sx={{ alignItems: 'baseline' }}>
        <Typography variant="label" color="text.secondary">
          Started
        </Typography>
        <Typography variant="body2">{started}</Typography>
      </Stack>

      <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center' }}>
        <Typography component="label" htmlFor={targetId} variant="label" color="text.secondary" sx={{ mr: 0.5 }}>
          Target
        </Typography>
        <InputBase
          id={targetId}
          type="date"
          value={targetDate ?? ''}
          onChange={(e) => onTargetChange(e.target.value || undefined)}
          slotProps={{ input: { min: createdAt.slice(0, 10), 'aria-describedby': t ? `${targetId}-status` : undefined } }}
          sx={{ typography: 'body2', px: 0.75, border: 1, borderColor: 'desk.line', borderRadius: 1, bgcolor: 'background.paper', '&.Mui-focused': { outline: 2, outlineColor: 'primary.main' } }}
        />
        {targetDate && (
          <Tooltip title="Clear the target date">
            <IconButton size="small" aria-label="Clear the target date" onClick={() => onTargetChange(undefined)} sx={{ color: 'text.secondary' }}>
              <CloseIcon fontSize="small" />
            </IconButton>
          </Tooltip>
        )}
      </Stack>

      {t && status && Icon ? (
        <Stack id={`${targetId}-status`} direction="row" spacing={1.25} sx={{ alignItems: 'center', minWidth: 0 }}>
          <LinearProgress
            variant="determinate"
            value={Math.round(t.used * 100)}
            aria-label="Time used toward the target date"
            aria-valuetext={`${Math.round(t.used * 100)}% of the time used. ${daysLeftText(t.daysLeft)}.`}
            sx={{
              width: 140,
              height: 8,
              borderRadius: 4,
              bgcolor: 'desk.main',
              boxShadow: (theme) => `inset 0 0 0 1px ${theme.palette.desk.line}`,
              '& .MuiLinearProgress-bar': { bgcolor: status.bar, borderRadius: 4 },
            }}
          />
          <Box
            component="span"
            sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, px: 1, py: 0.25, borderRadius: 4, bgcolor: status.chip, color: status.text, typography: 'body2', fontWeight: 700, whiteSpace: 'nowrap' }}
          >
            <Icon sx={{ fontSize: 16 }} aria-hidden="true" />
            {status.label}
          </Box>
          <Typography variant="body2" sx={{ fontWeight: 600, whiteSpace: 'nowrap' }}>
            {daysLeftText(t.daysLeft)}
          </Typography>
        </Stack>
      ) : (
        <Typography variant="body2" color="text.secondary">
          Set a target date to see how much time is left.
        </Typography>
      )}
    </Stack>
  );
}
