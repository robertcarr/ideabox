/**
 * The admin area's charts, drawn as plain SVG (no chart library). Built to the dataviz rules:
 * thin marks with 4px rounded data ends on a baseline, recessive grid, a hover tooltip per mark with
 * a hit target bigger than the mark, text in text colors (never the series color), and a table view
 * for every chart.
 */
import { Box, Button, Paper, Stack, Table, TableBody, TableCell, TableHead, TableRow, Tooltip, Typography } from '@mui/material';
import { useId, useState, type ReactNode } from 'react';
import { useElementWidth } from '../../hooks/useElementWidth';
import { chartColors, colors } from '../../theme/tokens';
import { fmt } from '../../lib/adminApi';

export interface Point {
  /** What the point is (a date, an hour); shown in tooltips and the table. */
  label: string;
  /** A short axis label, or '' to leave this point's tick unlabelled. */
  tick?: string;
  value: number | null;
}

// ---- Stat tile --------------------------------------------------------------------------------------

export function StatTile({
  label,
  value,
  detail,
  trend,
  tone,
}: {
  label: string;
  value: string;
  /** A line under the value: a comparison, a breakdown. */
  detail?: ReactNode;
  /** Up to the last 30 values, oldest first; drawn as a sparkline (current period in the accent). */
  trend?: number[];
  /** Marks a value that needs attention (with words in `detail`, never color alone). */
  tone?: 'alert';
}) {
  return (
    <Paper variant="outlined" sx={{ p: 2, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 0.5, borderColor: tone === 'alert' ? 'error.main' : undefined }}>
      <Typography variant="body2" color="text.secondary" component="h3" sx={{ fontWeight: 500 }}>
        {label}
      </Typography>
      <Typography component="p" sx={{ fontSize: '1.75rem', fontWeight: 600, lineHeight: 1.15, fontVariantNumeric: 'tabular-nums' }}>
        {value}
      </Typography>
      {detail && (
        <Typography variant="body2" color={tone === 'alert' ? 'error.main' : 'text.secondary'} component="div">
          {detail}
        </Typography>
      )}
      {trend && trend.length > 1 && <Sparkline values={trend} label={`${label}, daily trend`} />}
    </Paper>
  );
}

function Sparkline({ values, label }: { values: number[]; label: string }) {
  const w = 120;
  const h = 28;
  const max = Math.max(1, ...values);
  const step = w / (values.length - 1);
  const pts = values.map((v, i) => [i * step, h - 2 - (v / max) * (h - 4)] as const);
  const d = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const [lx, ly] = pts[pts.length - 1];
  return (
    <Box component="svg" viewBox={`-2 0 ${w + 6} ${h}`} role="img" aria-label={label} sx={{ width: 126, height: h, mt: 0.5, overflow: 'visible' }}>
      <path d={d} fill="none" stroke={chartColors.seriesMuted} strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={lx} cy={ly} r={3} fill={chartColors.series} stroke={colors.surface} strokeWidth={1.5} />
    </Box>
  );
}

// ---- Chart card (title, the chart, and its table view) -------------------------------------------

export function ChartCard({
  title,
  summary,
  children,
  table,
  action,
}: {
  title: string;
  /** The headline number or a one-line reading of the chart. */
  summary?: ReactNode;
  children: ReactNode;
  /** The same data as a table: [header row, ...rows]. */
  table?: (string | number)[][];
  action?: ReactNode;
}) {
  const [showTable, setShowTable] = useState(false);
  const id = useId();
  return (
    <Paper variant="outlined" sx={{ p: 2, minWidth: 0 }} aria-labelledby={id} component="section">
      <Stack direction="row" spacing={1} sx={{ alignItems: 'baseline', mb: 1 }}>
        <Typography id={id} variant="h3" component="h3" sx={{ flex: 1 }}>
          {title}
        </Typography>
        {action}
        {table && (
          <Button size="small" onClick={() => setShowTable((v) => !v)} aria-expanded={showTable}>
            {showTable ? 'Chart' : 'Table'}
          </Button>
        )}
      </Stack>
      {summary && (
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }} component="div">
          {summary}
        </Typography>
      )}
      {showTable && table ? <DataTable rows={table} /> : children}
    </Paper>
  );
}

function DataTable({ rows }: { rows: (string | number)[][] }) {
  const [head, ...body] = rows;
  return (
    <Box sx={{ maxHeight: 260, overflow: 'auto' }}>
      <Table size="small" stickyHeader>
        <TableHead>
          <TableRow>
            {head.map((h, i) => (
              <TableCell key={i} align={i ? 'right' : 'left'}>
                {h}
              </TableCell>
            ))}
          </TableRow>
        </TableHead>
        <TableBody>
          {body.map((r, j) => (
            <TableRow key={j}>
              {r.map((c, i) => (
                <TableCell key={i} align={i ? 'right' : 'left'} sx={{ fontVariantNumeric: 'tabular-nums' }}>
                  {typeof c === 'number' ? fmt(c) : c}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Box>
  );
}

// ---- Column chart (one series over time) ---------------------------------------------------------

const AXIS_W = 40;
const AXIS_H = 20;

function niceMax(n: number): number {
  if (n <= 4) return 4;
  const mag = 10 ** Math.floor(Math.log10(n));
  const step = [1, 2, 2.5, 5, 10].find((s) => s * mag * 4 >= n) ?? 10;
  return step * mag * 4;
}

/** Columns for one measure over time. Gaps (null) draw nothing; zero draws a hairline on the baseline. */
export function ColumnChart({ points, label, height = 160, format = fmt }: { points: Point[]; label: string; height?: number; format?: (n: number) => string }) {
  const { ref, width } = useElementWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const w = Math.max(120, (width ?? 480) - AXIS_W);
  const plotH = height - AXIS_H;
  const top = niceMax(Math.max(0, ...points.map((p) => (Number.isFinite(p.value) ? (p.value as number) : 0))));
  const slot = w / Math.max(1, points.length);
  const bar = Math.max(2, Math.min(24, slot - 2));
  const y = (v: number) => plotH - (v / top) * (plotH - 6);
  const ticks = [0, top / 2, top];

  return (
    <Box ref={ref} sx={{ position: 'relative', width: '100%' }}>
      <svg width="100%" height={height} role="img" aria-label={label} style={{ display: 'block', overflow: 'visible' }}>
        <g transform={`translate(${AXIS_W},0)`}>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={0} x2={w} y1={y(t)} y2={y(t)} stroke={t ? chartColors.grid : colors.line} strokeWidth={1} />
              <text x={-6} y={y(t)} dy="0.32em" textAnchor="end" fontSize={11} fill={colors.inkMuted}>
                {format(t)}
              </text>
            </g>
          ))}
          {points.map((p, i) => {
            const x = i * slot + (slot - bar) / 2;
            const v = p.value ?? 0;
            const h = Math.max(p.value == null ? 0 : 1, plotH - y(v));
            const r = Math.min(4, bar / 2, h);
            return (
              <g key={i}>
                {p.value != null && (
                  <path
                    d={`M${x},${plotH} V${plotH - h + r} Q${x},${plotH - h} ${x + r},${plotH - h} H${x + bar - r} Q${x + bar},${plotH - h} ${x + bar},${plotH - h + r} V${plotH} Z`}
                    fill={chartColors.series}
                    opacity={hover == null || hover === i ? 1 : 0.55}
                  />
                )}
                {p.tick && (
                  <text x={x + bar / 2} y={plotH + 14} textAnchor="middle" fontSize={11} fill={colors.inkMuted}>
                    {p.tick}
                  </text>
                )}
                {/* The hit target: the whole column, taller and wider than the bar. */}
                <rect
                  x={i * slot}
                  y={0}
                  width={slot}
                  height={plotH}
                  fill="transparent"
                  onMouseEnter={() => setHover(i)}
                  onMouseLeave={() => setHover(null)}
                />
              </g>
            );
          })}
        </g>
      </svg>
      {hover != null && points[hover] && (
        <Paper
          elevation={3}
          role="tooltip"
          sx={{
            position: 'absolute',
            pointerEvents: 'none',
            top: 0,
            left: Math.min(Math.max(0, AXIS_W + hover * slot + slot / 2 - 70), (width ?? 480) - 140),
            px: 1.25,
            py: 0.75,
            minWidth: 120,
          }}
        >
          <Typography variant="caption" color="text.secondary" component="p">
            {points[hover].label}
          </Typography>
          <Typography variant="body2" sx={{ fontWeight: 600 }}>
            {points[hover].value == null ? 'No data' : format(points[hover].value as number)}
          </Typography>
        </Paper>
      )}
    </Box>
  );
}

// ---- Segmented bar (one whole, split into parts) ---------------------------------------------------

export interface Part {
  key: string;
  label: string;
  value: number;
  color: string;
}

/** The tall segmented bar: each part's share printed inside it, names in the legend below. */
export function SegmentedBar({ parts, label }: { parts: Part[]; label: string }) {
  const sum = parts.reduce((a, p) => a + p.value, 0);
  const shown = parts.filter((p) => p.value > 0);
  const share = (v: number) => `${Math.round((v / Math.max(1, sum)) * 100)}%`;
  return (
    <Box>
      <Box role="img" aria-label={`${label}: ${parts.map((p) => `${p.label} ${p.value} (${share(p.value)})`).join(', ')}`} sx={{ display: 'flex', gap: '2px', height: 28 }}>
        {sum === 0 && <Box sx={{ flex: 1, borderRadius: '4px', bgcolor: chartColors.grid }} />}
        {shown.map((p) => (
          <Tooltip key={p.key} title={`${p.label}: ${fmt(p.value)} (${share(p.value)})`}>
            <Box
              tabIndex={0}
              aria-label={`${p.label}: ${p.value}, ${share(p.value)}`}
              sx={{
                flex: `${p.value} 1 0`,
                minWidth: 4,
                bgcolor: p.color,
                borderRadius: '4px',
                display: 'flex',
                alignItems: 'center',
                px: 0.75,
                overflow: 'hidden',
                '&:focus-visible': { outline: `2px solid ${colors.ink}`, outlineOffset: 2 },
              }}
            >
              {p.value / Math.max(1, sum) >= 0.08 && (
                <Typography variant="caption" sx={{ color: colors.ink, fontWeight: 600 }}>
                  {share(p.value)}
                </Typography>
              )}
            </Box>
          </Tooltip>
        ))}
      </Box>
      <Stack direction="row" spacing={2} useFlexGap sx={{ flexWrap: 'wrap', mt: 1 }} component="ul" aria-label="Legend" style={{ listStyle: 'none', padding: 0, margin: '8px 0 0' }}>
        {parts.map((p) => (
          <Stack key={p.key} direction="row" spacing={0.75} component="li" sx={{ alignItems: 'center' }}>
            <Box aria-hidden sx={{ width: 10, height: 10, borderRadius: '3px', bgcolor: p.color }} />
            <Typography variant="body2">{p.label}</Typography>
          </Stack>
        ))}
      </Stack>
    </Box>
  );
}

// ---- Ranked bars (a list of things by count) -------------------------------------------------------

export function RankedBars({ rows, label, max = 10 }: { rows: { name: string; value: number }[]; label: string; max?: number }) {
  const top = Math.max(1, ...rows.map((r) => r.value));
  return (
    <Stack spacing={0.75} component="ol" aria-label={label} sx={{ listStyle: 'none', p: 0, m: 0 }}>
      {rows.slice(0, max).map((r) => (
        <Box component="li" key={r.name} sx={{ display: 'grid', gridTemplateColumns: '110px 1fr 56px', alignItems: 'center', gap: 1 }}>
          <Typography variant="body2" noWrap title={r.name}>
            {r.name}
          </Typography>
          <Box sx={{ height: 12, bgcolor: chartColors.grid, borderRadius: '4px', overflow: 'hidden' }}>
            <Box sx={{ width: `${(r.value / top) * 100}%`, height: '100%', bgcolor: chartColors.series, borderRadius: '0 4px 4px 0' }} />
          </Box>
          <Typography variant="body2" sx={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
            {fmt(r.value)}
          </Typography>
        </Box>
      ))}
      {rows.length === 0 && (
        <Typography variant="body2" color="text.secondary">
          Nothing yet.
        </Typography>
      )}
    </Stack>
  );
}
