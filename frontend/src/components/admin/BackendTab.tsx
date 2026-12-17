import ErrorOutlineIcon from '@mui/icons-material/Error';
import RefreshIcon from '@mui/icons-material/Refresh';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import {
  Alert,
  Box,
  Button,
  Collapse,
  LinearProgress,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import { useState } from 'react';
import { fmt, fmtMs, fmtWhen, type AdminApi, type Backend, type ErrorLine } from '../../lib/adminApi';
import { ErrorState, LoadingState } from '../StateViews';
import { ChartCard, ColumnChart, StatTile } from './charts';
import { timePoints } from './points';
import { useLoad } from './useLoad';

const RANGES = [
  { hours: 24, label: '24 hours' },
  { hours: 24 * 7, label: '7 days' },
  { hours: 24 * 30, label: '30 days' },
];

const short = (fn: string) => fn.replace(/^ideaboard-[a-z]+-/, '');

export function BackendTab({ api }: { api: AdminApi }) {
  const [hours, setHours] = useState(24);
  const backend = useLoad(() => api.backend(hours), [hours]);
  const routes = useLoad(() => api.routes(hours), [hours]);

  return (
    <Stack spacing={2.5}>
      <Stack direction="row" spacing={2} sx={{ alignItems: 'center', flexWrap: 'wrap' }} useFlexGap>
        <Typography variant="h2" component="h2" sx={{ flex: 1 }}>
          Backend
        </Typography>
        {backend.data && (
          <Typography variant="body2" color="text.secondary">
            Updated {fmtWhen(backend.data.generatedAt)}
          </Typography>
        )}
        <ToggleButtonGroup size="small" exclusive value={hours} onChange={(_, v) => v && setHours(v)} aria-label="Period">
          {RANGES.map((r) => (
            <ToggleButton key={r.hours} value={r.hours}>
              {r.label}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
        <Button
          size="small"
          startIcon={<RefreshIcon />}
          disabled={backend.loading}
          onClick={() => {
            backend.reload();
            routes.reload();
          }}
        >
          Refresh
        </Button>
      </Stack>
      {backend.loading && <LinearProgress aria-label="Loading" />}
      {backend.error && <ErrorState message={backend.error} onRetry={backend.reload} />}
      {!backend.data && backend.loading && <LoadingState label="Loading backend statistics" rows={3} />}
      {backend.data && <BackendBody data={backend.data} />}
      {backend.data && (
        <ChartCard
          title="Requests by route"
          summary="From the API's access logs: which parts of the app are used most, and how fast they answer."
          action={
            <Button size="small" onClick={routes.reload} disabled={routes.loading}>
              Reload
            </Button>
          }
        >
          {routes.loading && <LinearProgress aria-label="Loading routes" />}
          {routes.error && <ErrorState message={routes.error} onRetry={routes.reload} />}
          {routes.data && routes.data.status !== 'Complete' && (
            <Typography variant="body2" color="text.secondary">
              The log search is still running ({routes.data.status}). Reload in a moment.
            </Typography>
          )}
          {routes.data && routes.data.routes.length > 0 && (
            <TableContainer sx={{ maxHeight: 420 }}>
              <Table size="small" stickyHeader>
                <TableHead>
                  <TableRow>
                    <TableCell>Route</TableCell>
                    <TableCell align="right">Requests</TableCell>
                    <TableCell align="right">Average</TableCell>
                    <TableCell align="right">p95</TableCell>
                    <TableCell align="right">4xx</TableCell>
                    <TableCell align="right">5xx</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {routes.data.routes.map((r) => (
                    <TableRow key={r.route}>
                      <TableCell sx={{ fontFamily: 'monospace', fontSize: '0.8125rem' }}>{r.route}</TableCell>
                      <TableCell align="right">{fmt(r.requests)}</TableCell>
                      <TableCell align="right">{fmtMs(r.avgMs)}</TableCell>
                      <TableCell align="right">{fmtMs(r.p95Ms)}</TableCell>
                      <TableCell align="right">{fmt(r.errors4xx)}</TableCell>
                      <TableCell align="right" sx={{ color: r.errors5xx ? 'error.main' : undefined, fontWeight: r.errors5xx ? 600 : undefined }}>
                        {fmt(r.errors5xx)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          )}
          {routes.data && routes.data.status === 'Complete' && routes.data.routes.length === 0 && (
            <Typography variant="body2" color="text.secondary">
              No requests in this period.
            </Typography>
          )}
        </ChartCard>
      )}
    </Stack>
  );
}

function BackendBody({ data }: { data: Backend }) {
  const lambdaErrors = data.functions.reduce((n, f) => n + f.errors, 0);
  const points = (values: (number | null)[]) => timePoints(data.times, values, data.periodSeconds);
  const bucket = data.periodSeconds >= 86400 ? 'day' : data.periodSeconds >= 6 * 3600 ? '6 hours' : 'hour';
  const timeRows = (values: (number | null)[], name: string): (string | number)[][] => [
    ['Time', name],
    ...data.times.map((t, i) => [new Date(t).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric' }), values[i] ?? '–']),
  ];

  return (
    <Stack spacing={2.5}>
      <Box component="section" aria-label="Needs attention">
        {data.alerts.length === 0 && data.problems.length === 0 ? (
          <Alert severity="success" variant="outlined">
            Nothing needs attention in this period.
          </Alert>
        ) : (
          <Stack spacing={1}>
            {data.alerts.map((a, i) => (
              <Alert key={i} severity={a.level === 'critical' ? 'error' : 'warning'} icon={a.level === 'critical' ? <ErrorOutlineIcon /> : <WarningAmberIcon />}>
                <strong>{a.level === 'critical' ? 'Critical' : 'Warning'}:</strong> {a.message}
              </Alert>
            ))}
            {data.problems.map((p) => (
              <Alert key={p} severity="info">
                {p}
              </Alert>
            ))}
          </Stack>
        )}
      </Box>

      <Box component="section" aria-label="Key numbers" sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))' }}>
        <StatTile label="API requests" value={fmt(data.api.requests)} detail={`${fmt(data.api.errors4xx)} client errors (4xx)`} />
        <StatTile
          label="API server errors"
          value={fmt(data.api.errors5xx)}
          detail={data.api.requests ? `${((data.api.errors5xx / data.api.requests) * 100).toFixed(2)}% of requests` : 'No requests'}
          tone={data.api.errors5xx ? 'alert' : undefined}
        />
        <StatTile label="API latency" value={fmtMs(data.api.p95Ms)} detail={`p95 (worst ${bucket}) · median ${fmtMs(data.api.p50Ms)}`} />
        <StatTile label="Lambda errors" value={fmt(lambdaErrors)} detail={`${fmt(data.functions.reduce((n, f) => n + f.throttles, 0))} throttles`} tone={lambdaErrors ? 'alert' : undefined} />
        <StatTile label="Sign-ins" value={fmt(data.signIns.signIns)} detail={`${fmt(data.signIns.tokenRefreshes)} sessions renewed`} />
        <StatTile
          label="Emails sent"
          value={fmt(data.email.send)}
          detail={`${fmt(data.email.delivery)} delivered · ${fmt(data.email.bounce)} bounced · ${fmt(data.email.complaint)} spam reports`}
          tone={data.email.bounce || data.email.complaint ? 'alert' : undefined}
        />
      </Box>

      <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr', lg: '1fr 1fr 1fr' } }}>
        <ChartCard title={`API requests per ${bucket}`} table={timeRows(data.api.series.requests, 'Requests')}>
          <ColumnChart label={`API requests per ${bucket}`} points={points(data.api.series.requests)} />
        </ChartCard>
        <ChartCard title={`API server errors per ${bucket}`} table={timeRows(data.api.series.errors5xx, '5xx')}>
          <ColumnChart label={`API server errors per ${bucket}`} points={points(data.api.series.errors5xx)} />
        </ChartCard>
        <ChartCard title={`API latency, p95 per ${bucket}`} table={timeRows(data.api.series.p95Ms, 'p95 (ms)')}>
          <ColumnChart label={`API latency p95 per ${bucket}`} points={points(data.api.series.p95Ms)} format={fmtMs} />
        </ChartCard>
      </Box>

      <ChartCard title="Lambda functions" summary="Durations are per invocation; p95 and max are the worst bucket in the period.">
        <TableContainer>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Function</TableCell>
                <TableCell align="right">Invocations</TableCell>
                <TableCell align="right">Errors</TableCell>
                <TableCell align="right">Error rate</TableCell>
                <TableCell align="right">Throttles</TableCell>
                <TableCell align="right">Average</TableCell>
                <TableCell align="right">p95</TableCell>
                <TableCell align="right">Max</TableCell>
                <TableCell align="right">Peak concurrency</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {data.functions.map((f) => (
                <TableRow key={f.name}>
                  <TableCell sx={{ fontWeight: 600 }} title={f.name}>
                    {short(f.name)}
                  </TableCell>
                  <TableCell align="right">{fmt(f.invocations)}</TableCell>
                  <TableCell align="right" sx={{ color: f.errors ? 'error.main' : undefined, fontWeight: f.errors ? 600 : undefined }}>
                    {fmt(f.errors)}
                  </TableCell>
                  <TableCell align="right">{f.invocations ? `${f.errorRate}%` : '–'}</TableCell>
                  <TableCell align="right">{fmt(f.throttles)}</TableCell>
                  <TableCell align="right">{fmtMs(f.avgMs)}</TableCell>
                  <TableCell align="right">{fmtMs(f.p95Ms)}</TableCell>
                  <TableCell align="right">{fmtMs(f.maxMs)}</TableCell>
                  <TableCell align="right">{fmt(f.peakConcurrency)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      </ChartCard>

      <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr', md: '1fr 1fr', lg: 'repeat(3, 1fr)' } }}>
        {data.functions.map((f) => (
          <ChartCard key={f.name} title={`${short(f.name)}: invocations per ${bucket}`} summary={`${fmt(f.invocations)} in all, ${fmt(f.errors)} failed.`} table={timeRows(f.series.invocations, 'Invocations')}>
            <ColumnChart label={`${short(f.name)} invocations per ${bucket}`} points={points(f.series.invocations)} height={120} />
          </ChartCard>
        ))}
      </Box>

      <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' } }}>
        <ChartCard title="Database (DynamoDB)">
          <Facts
            rows={[
              ['Read units used', fmt(data.database.readUnits)],
              ['Write units used', fmt(data.database.writeUnits)],
              ['Throttled requests', fmt(data.database.throttles)],
            ]}
          />
        </ChartCard>
        <ChartCard title="Settings">
          <Facts
            rows={[
              ['Stage', data.config.stage],
              ['Backend version', data.config.version],
              ['AI provider', data.config.aiProvider],
              ['AI model', `${data.config.aiModel} (fallback ${data.config.aiFallbackModel})`],
              ['AI questions per person per day (cap)', String(data.config.aiDailyQuestions)],
              ['Region', data.config.region],
            ]}
          />
        </ChartCard>
      </Box>

      <ChartCard title="Recent errors" summary={`The newest error lines from the Lambdas' logs in this period (${data.recentErrors.length} shown).`}>
        {data.recentErrors.length === 0 ? (
          <Typography variant="body2" color="text.secondary">
            No errors logged in this period.
          </Typography>
        ) : (
          <Stack spacing={1} component="ul" sx={{ listStyle: 'none', p: 0, m: 0 }}>
            {data.recentErrors.map((e, i) => (
              <ErrorRow key={`${e.time}-${i}`} error={e} />
            ))}
          </Stack>
        )}
      </ChartCard>
    </Stack>
  );
}

function Facts({ rows }: { rows: [string, string][] }) {
  return (
    <Box component="dl" sx={{ display: 'grid', gridTemplateColumns: 'auto 1fr', columnGap: 2, rowGap: 0.75, m: 0 }}>
      {rows.map(([k, v]) => (
        <Box key={k} sx={{ display: 'contents' }}>
          <Typography component="dt" variant="body2" color="text.secondary">
            {k}
          </Typography>
          <Typography component="dd" variant="body2" sx={{ m: 0, fontVariantNumeric: 'tabular-nums', wordBreak: 'break-word' }}>
            {v}
          </Typography>
        </Box>
      ))}
    </Box>
  );
}

function ErrorRow({ error }: { error: ErrorLine }) {
  const [open, setOpen] = useState(false);
  return (
    <Box component="li" sx={{ borderLeft: 3, borderColor: 'error.main', pl: 1.5, py: 0.5 }}>
      <Stack direction="row" spacing={1} sx={{ alignItems: 'baseline', flexWrap: 'wrap' }} useFlexGap>
        <Typography variant="body2" sx={{ fontWeight: 600 }}>
          {error.message || 'Error'}
        </Typography>
        {error.errorType && (
          <Typography variant="body2" sx={{ fontFamily: 'monospace' }}>
            {error.errorType}
          </Typography>
        )}
      </Stack>
      <Typography variant="caption" color="text.secondary" component="p">
        {short(error.function)} · {new Date(error.time).toLocaleString()} {error.where ? `· ${error.where}` : ''} {error.requestId ? `· request ${error.requestId}` : ''}
      </Typography>
      {error.trace && (
        <>
          <Button size="small" onClick={() => setOpen((v) => !v)} aria-expanded={open} sx={{ px: 0, minWidth: 0 }}>
            {open ? 'Hide trace' : 'Show trace'}
          </Button>
          <Collapse in={open}>
            <Box component="pre" sx={{ fontSize: '0.75rem', bgcolor: 'background.default', p: 1, borderRadius: 1, overflow: 'auto', maxHeight: 240, m: 0 }}>
              {error.trace}
            </Box>
          </Collapse>
        </>
      )}
    </Box>
  );
}
