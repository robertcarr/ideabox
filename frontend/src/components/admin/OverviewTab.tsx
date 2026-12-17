import RefreshIcon from '@mui/icons-material/Refresh';
import { Box, Button, Chip, LinearProgress, Stack, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import { useState } from 'react';
import { fmt, fmtMoney, fmtWhen, type AdminApi, type Overview } from '../../lib/adminApi';
import { chartColors } from '../../theme/tokens';
import { ErrorState, LoadingState } from '../StateViews';
import { ChartCard, ColumnChart, RankedBars, SegmentedBar, StatTile } from './charts';
import { dailyPoints } from './points';
import { useLoad } from './useLoad';

const PLAN_LABELS: Record<string, string> = {
  pro_month: 'Pro, monthly',
  pro_year: 'Pro, yearly',
  founding_month: 'Founding Pro, monthly',
  founding_year: 'Founding Pro, yearly',
};

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

function change(now: number, before: number): string {
  if (!before) return now ? 'none in the period before' : 'none in the period before either';
  const pct = Math.round(((now - before) / before) * 100);
  return `${pct >= 0 ? '+' : ''}${pct}% on the period before`;
}

export function OverviewTab({ api, onOpen }: { api: AdminApi; onOpen: (tab: 'backend' | 'people' | 'support') => void }) {
  const [days, setDays] = useState(30);
  const [refresh, setRefresh] = useState(0);
  const { data, error, loading, reload } = useLoad(() => api.overview(days, refresh > 0), [days, refresh]);

  return (
    <Stack spacing={2.5}>
      <Stack direction="row" spacing={2} sx={{ alignItems: 'center', flexWrap: 'wrap' }} useFlexGap>
        <Typography variant="h2" component="h2" sx={{ flex: 1 }}>
          Overview
        </Typography>
        {data && (
          <Typography variant="body2" color="text.secondary">
            Accounts counted {fmtWhen(data.censusAt)}
          </Typography>
        )}
        <ToggleButtonGroup size="small" exclusive value={days} onChange={(_, v) => v && setDays(v)} aria-label="Period">
          {[7, 30, 90].map((d) => (
            <ToggleButton key={d} value={d}>
              {d} days
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
        <Button size="small" startIcon={<RefreshIcon />} onClick={() => setRefresh((n) => n + 1)} disabled={loading}>
          Refresh
        </Button>
      </Stack>
      {loading && <LinearProgress aria-label="Loading" />}
      {error && <ErrorState message={error} onRetry={reload} />}
      {!data && loading && <LoadingState label="Loading the overview" rows={3} />}
      {data && <OverviewBody data={data} onOpen={onOpen} />}
    </Stack>
  );
}

function OverviewBody({ data, onOpen }: { data: Overview; onOpen: (tab: 'backend' | 'people' | 'support') => void }) {
  const a = data.activity;
  const period = `last ${data.days} days`;
  const last = a[a.length - 1];
  const logins = sum(a.map((d) => d.logins));
  const aiCalls = sum(a.map((d) => d.aiCalls));
  const tokens = sum(a.map((d) => d.inputTokens + d.outputTokens));
  const errors = sum(a.map((d) => d.errors));
  const errorsToday = last?.errors ?? 0;
  const acc = data.accounts;
  const paying = acc.paid;
  const users = acc.total - acc.new;
  const trend = (f: (d: (typeof a)[number]) => number) => a.slice(-30).map(f);

  const parts = [
    { key: 'paid', label: 'Paid', value: acc.paid, color: chartColors.states.paid },
    { key: 'comped', label: 'Comped Pro', value: acc.comped, color: chartColors.states.comped },
    { key: 'trial', label: 'On trial', value: acc.trial, color: chartColors.states.trial },
    { key: 'free', label: 'Free', value: acc.free, color: chartColors.states.free },
  ];

  return (
    <Stack spacing={2.5}>
      <Box component="section" aria-label="Key numbers" sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: 'repeat(auto-fill, minmax(165px, 1fr))' }}>
        <StatTile
          label={`Sign-ups, ${period}`}
          value={fmt(data.signups.total)}
          detail={change(data.signups.total, data.signups.previous)}
          trend={data.signups.series.slice(-30).map((s) => s.count)}
        />
        <StatTile
          label="ARR"
          value={fmtMoney(data.revenue.arr)}
          detail={
            <>
              {fmtMoney(data.revenue.mrr)} a month at list prices
              {data.revenue.pastDue > 0 && <> · {data.revenue.pastDue} past due</>}
            </>
          }
          tone={data.revenue.pastDue > 0 ? 'alert' : undefined}
        />
        <StatTile
          label="Paid vs. free"
          value={`${fmt(paying)} paid`}
          detail={`${users ? Math.round((paying / users) * 100) : 0}% of ${fmt(users)} people · ${fmt(acc.free)} free · ${fmt(acc.trial)} on trial`}
        />
        <StatTile label={`Sign-ins, ${period}`} value={fmt(logins)} detail={`${fmt(last?.active ?? 0)} people active today`} trend={trend((d) => d.logins)} />
        <StatTile
          label={`Model calls, ${period}`}
          value={fmt(aiCalls)}
          detail={`${fmt(tokens)} tokens${sum(a.map((d) => d.aiFailures)) ? ` · ${fmt(sum(a.map((d) => d.aiFailures)))} failed` : ''}`}
          trend={trend((d) => d.aiCalls)}
        />
        <StatTile
          label={`Errors, ${period}`}
          value={fmt(errors)}
          detail={errorsToday ? `${fmt(errorsToday)} today: see Backend` : 'None today'}
          trend={trend((d) => d.errors)}
          tone={errorsToday ? 'alert' : undefined}
        />
        <StatTile
          label={`Support messages, ${period}`}
          value={fmt(data.support.total)}
          detail={
            data.support.total
              ? `${fmt(data.support.problems)} problem reports · average rating ${data.support.averageRating ?? '–'} of 5`
              : 'Nothing sent'
          }
          tone={data.support.problems ? 'alert' : undefined}
        />
      </Box>

      <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr', lg: '1fr 1fr' } }}>
        <ChartCard
          title="Sign-ups per day"
          summary="New accounts, counted on their first visit to the app."
          table={[['Day', 'Sign-ups'], ...data.signups.series.map((s) => [s.date, s.count])]}
        >
          <ColumnChart label="Sign-ups per day" points={dailyPoints(data.signups.series, (s) => s.count)} />
        </ChartCard>
        <ChartCard
          title="Sign-ins per day"
          summary="Password and Google sign-ins (Cognito). Staying signed in does not count again."
          table={[['Day', 'Sign-ins', 'Active people'], ...a.map((d) => [d.date, d.logins, d.active])]}
        >
          <ColumnChart label="Sign-ins per day" points={dailyPoints(a, (d) => d.logins)} />
        </ChartCard>
        <ChartCard
          title="Active people per day"
          summary="Different people who used the app that day."
          table={[['Day', 'Active people'], ...a.map((d) => [d.date, d.active])]}
        >
          <ColumnChart label="Active people per day" points={dailyPoints(a, (d) => d.active)} />
        </ChartCard>
        <ChartCard
          title="Model calls per day"
          summary="Assistant questions and link summaries that reached the AI model."
          table={[['Day', 'Questions', 'Link summaries', 'Failed'], ...a.map((d) => [d.date, d.aiQuestions, d.aiPreviews, d.aiFailures])]}
        >
          <ColumnChart label="Model calls per day" points={dailyPoints(a, (d) => d.aiCalls)} />
        </ChartCard>
        <ChartCard
          title="Tokens per day"
          summary={`Input (including cached) and output tokens: ${fmt(sum(a.map((d) => d.inputTokens)))} in, ${fmt(sum(a.map((d) => d.outputTokens)))} out.`}
          table={[['Day', 'Input tokens', 'Output tokens'], ...a.map((d) => [d.date, d.inputTokens, d.outputTokens])]}
        >
          <ColumnChart label="Tokens per day" points={dailyPoints(a, (d) => d.inputTokens + d.outputTokens)} />
        </ChartCard>
        <ChartCard
          title="Errors per day"
          summary="Failed Lambda runs and API server errors (5xx)."
          table={[['Day', 'Errors'], ...a.map((d) => [d.date, d.errors])]}
          action={
            <Button size="small" onClick={() => onOpen('backend')}>
              Details
            </Button>
          }
        >
          <ColumnChart label="Errors per day" points={dailyPoints(a, (d) => d.errors)} />
        </ChartCard>
      </Box>

      <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr', lg: '1.3fr 1fr' } }}>
        <ChartCard
          title="Plan mix"
          summary={`${fmt(users)} people have used the app; ${fmt(acc.new)} more signed up and never came in. ${acc.disabled ? `${fmt(acc.disabled)} turned off.` : ''}`}
          table={[['Plan', 'People'], ...parts.map((p) => [p.label, p.value]), ['Not started', acc.new]]}
          action={
            <Button size="small" onClick={() => onOpen('people')}>
              People
            </Button>
          }
        >
          <SegmentedBar label="Plan mix" parts={parts} />
          <Stack spacing={0.5} sx={{ mt: 2 }}>
            <Typography variant="body2" sx={{ fontWeight: 600 }}>
              Subscriptions
            </Typography>
            {Object.keys(data.revenue.subscriptions).length === 0 && (
              <Typography variant="body2" color="text.secondary">
                No paid subscriptions yet.
              </Typography>
            )}
            {Object.entries(data.revenue.subscriptions).map(([k, n]) => (
              <Typography key={k} variant="body2">
                {PLAN_LABELS[k] ?? k}: {fmt(n)}
              </Typography>
            ))}
            <Typography variant="body2" color="text.secondary">
              Founding spots: {data.founding.taken} of {data.founding.seats} taken.
            </Typography>
          </Stack>
        </ChartCard>
        <ChartCard
          title="Widgets in use"
          summary={`${fmt(data.content.items)} items on ${fmt(data.content.ideas)} idea desks.`}
          table={[['Widget', 'Items'], ...data.content.widgets.map((w) => [w.kind, w.count])]}
        >
          <RankedBars label="Desk items by widget" rows={data.content.widgets.map((w) => ({ name: w.kind, value: w.count }))} />
        </ChartCard>
      </Box>

      <ChartCard
        title="Latest support messages"
        action={
          <Button size="small" onClick={() => onOpen('support')}>
            All messages
          </Button>
        }
      >
        {data.support.recent.length === 0 ? (
          <Typography variant="body2" color="text.secondary">
            No feedback in this period.
          </Typography>
        ) : (
          <Stack spacing={1.25} component="ul" sx={{ listStyle: 'none', p: 0, m: 0 }}>
            {data.support.recent.map((f) => (
              <Box component="li" key={f.id}>
                <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                  <Chip size="small" label={f.kind} variant={f.kind === 'problem' ? 'filled' : 'outlined'} color={f.kind === 'problem' ? 'error' : 'default'} />
                  <Typography variant="body2" color="text.secondary">
                    {f.rating} of 5 · {fmtWhen(f.createdAt)}
                  </Typography>
                </Stack>
                <Typography variant="body2" sx={{ mt: 0.25, whiteSpace: 'pre-wrap' }}>
                  {f.message || <em>No message</em>}
                </Typography>
              </Box>
            ))}
          </Stack>
        )}
      </ChartCard>
    </Stack>
  );
}
