import BedtimeIcon from '@mui/icons-material/BedtimeOutlined';
import WhatshotIcon from '@mui/icons-material/LocalFireDepartmentOutlined';
import RemoveIcon from '@mui/icons-material/Remove';
import TrendingUpIcon from '@mui/icons-material/TrendingUp';
import { Box, Stack, Tooltip, Typography } from '@mui/material';
import type { ReactNode } from 'react';
import { LEVELS, lastActiveText, trendText, type ActivityLevel, type ActivitySummary } from '../../lib/activity';
import { visuallyHidden } from '../../theme/a11y';

const SPARK_HEIGHT = 32;
const dayFmt = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' });

/** One hue, light to dark, with an icon and a word, so the level never relies on color alone. */
const LEVEL_STYLE: Record<ActivityLevel, { icon: ReactNode; sx: object }> = {
  'very-active': { icon: <WhatshotIcon fontSize="inherit" />, sx: { bgcolor: 'primary.main', color: 'primary.contrastText' } },
  active: { icon: <TrendingUpIcon fontSize="inherit" />, sx: { bgcolor: 'primary.light', color: 'primary.dark' } },
  quiet: { icon: <RemoveIcon fontSize="inherit" />, sx: { bgcolor: 'desk.main', color: 'text.primary' } },
  dormant: { icon: <BedtimeIcon fontSize="inherit" />, sx: { border: 1, borderColor: 'desk.line', color: 'text.secondary' } },
};

export function ActivityLevelPill({ level }: { level: ActivityLevel }) {
  const style = LEVEL_STYLE[level];
  return (
    <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center', px: 1, py: 0.25, borderRadius: 5, typography: 'body2', fontWeight: 600, width: 'fit-content', ...style.sx }}>
      <Box component="span" aria-hidden="true" sx={{ display: 'flex', fontSize: '1rem' }}>
        {style.icon}
      </Box>
      <span>{LEVELS[level].label}</span>
    </Stack>
  );
}

/**
 * A stat tile for one idea's activity: level, this week's changes, the trend, and a
 * 14-day bar sparkline (earlier days in the muted step, this week in the accent).
 */
export function ActivityTile({ activity, ideaTitle }: { activity: ActivitySummary; ideaTitle: string }) {
  const max = Math.max(1, ...activity.daily.map((d) => d.count));
  const trend = trendText(activity);
  const tableId = `activity-table-${activity.ideaId}`;

  return (
    <Stack spacing={1}>
      <ActivityLevelPill level={activity.level} />
      <Typography variant="body2">
        <Box component="strong" sx={{ fontSize: '1.125rem', mr: 0.5 }}>
          {activity.thisWeek}
        </Box>
        change{activity.thisWeek === 1 ? '' : 's'} this week
        {trend && (
          <Box component="span" sx={{ color: 'text.secondary' }}>
            {' · '}
            {trend}
          </Box>
        )}
      </Typography>

      <Box
        role="img"
        aria-label={`${ideaTitle}: ${activity.thisWeek} changes in the last 7 days, ${activity.lastWeek} in the 7 days before.`}
        aria-describedby={tableId}
        sx={{ display: 'flex', alignItems: 'flex-end', gap: '2px', height: SPARK_HEIGHT, borderBottom: 1, borderColor: 'desk.line' }}
      >
        {activity.daily.map((d, i) => {
          const current = i >= activity.daily.length - 7;
          return (
            <Tooltip key={d.date} title={`${dayFmt.format(new Date(`${d.date}T12:00:00`))}: ${d.count} change${d.count === 1 ? '' : 's'}`} placement="top" disableInteractive>
              {/* The hover target is the full column, taller than the bar. */}
              <Box aria-hidden="true" sx={{ flex: 1, maxWidth: 12, height: '100%', display: 'flex', alignItems: 'flex-end' }}>
                {d.count > 0 && (
                  <Box
                    sx={{
                      width: '100%',
                      height: `${Math.max(8, (d.count / max) * 100)}%`,
                      bgcolor: current ? 'activity.current' : 'activity.past',
                      borderRadius: '4px 4px 0 0',
                    }}
                  />
                )}
              </Box>
            </Tooltip>
          );
        })}
      </Box>
      <Stack direction="row" sx={{ justifyContent: 'space-between' }}>
        <Typography variant="body2" color="text.secondary">
          14 days
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {lastActiveText(activity.lastAt)}
        </Typography>
      </Stack>

      <Box component="table" id={tableId} sx={visuallyHidden}>
        <caption>Changes per day for {ideaTitle}</caption>
        <tbody>
          {activity.daily.map((d) => (
            <tr key={d.date}>
              <th scope="row">{dayFmt.format(new Date(`${d.date}T12:00:00`))}</th>
              <td>{d.count}</td>
            </tr>
          ))}
        </tbody>
      </Box>
    </Stack>
  );
}
