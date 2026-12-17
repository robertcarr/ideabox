import CheckIcon from '@mui/icons-material/Check';
import { Alert, Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, LinearProgress, Stack, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import { useEffect, useId, useState } from 'react';
import { FOUNDING_PLAN, FOUNDING_SEATS } from '../../config/plans';
import { useDataApi } from '../../hooks/dataApi';
import type { PlanInfo, PlanOverview } from '../../lib/dataApi';
import { trackBeginCheckout } from '../../lib/analytics';
import { ErrorState, LoadingState } from '../StateViews';

const dayFmt = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'long' });

function daysUntil(iso: string, now = new Date()): number {
  return Math.max(0, Math.ceil((new Date(iso).getTime() - now.getTime()) / 86_400_000));
}

/** "4 of 600 used", with a bar; amber near the end, red when used up. */
function Meter({ label, used, limit, resets }: { label: string; used: number; limit: number; resets: string }) {
  const pct = limit ? Math.min(100, Math.round((used / limit) * 100)) : 100;
  const left = Math.max(0, limit - used);
  return (
    <Stack spacing={0.5}>
      <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'baseline', gap: 2 }}>
        <Typography variant="body1" sx={{ fontWeight: 600 }}>
          {label}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {used} of {limit} used · {left} left
        </Typography>
      </Stack>
      <LinearProgress
        variant="determinate"
        value={pct}
        aria-label={label}
        aria-valuetext={`${used} of ${limit} used, ${left} left`}
        sx={{
          height: 8,
          borderRadius: 4,
          bgcolor: 'desk.main',
          '& .MuiLinearProgress-bar': { bgcolor: pct >= 100 ? 'error.main' : pct >= 80 ? 'warning.main' : 'primary.main' },
        }}
      />
      <Typography variant="caption" color="text.secondary">
        Starts again {resets}
      </Typography>
    </Stack>
  );
}

const price = (plan: PlanInfo) => (plan.priceMonth === 0 ? 'Free' : `US$${plan.priceMonth} a month, or US$${plan.priceYear} a year`);

function PlanCard({ plan, current }: { plan: PlanInfo; current: boolean }) {
  return (
    <Box
      component="section"
      aria-label={`${plan.name} plan`}
      sx={{ flex: 1, minWidth: 220, border: current ? 2 : 1, borderColor: current ? 'primary.main' : 'divider', borderRadius: 2, p: 2 }}
    >
      <Stack spacing={1}>
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
          <Typography variant="h3" component="h3">
            {plan.name}
          </Typography>
          {current && <Chip size="small" color="primary" label="Your plan" />}
        </Stack>
        <Typography variant="body1" sx={{ fontWeight: 700 }}>
          {price(plan)}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {plan.blurb}
        </Typography>
        <Box component="ul" sx={{ m: 0, pl: 0, listStyle: 'none', '& li': { display: 'flex', gap: 1, alignItems: 'flex-start', typography: 'body2', mb: 0.5 } }}>
          <li>
            <CheckIcon fontSize="small" color="primary" aria-hidden="true" />
            {plan.aiPerMonth} AI questions a month (up to {plan.aiPerDay} a day)
          </li>
          <li>
            <CheckIcon fontSize="small" color="primary" aria-hidden="true" />
            Unlimited ideas, desks and every widget
          </li>
        </Box>
      </Stack>
    </Box>
  );
}

/**
 * Paying for a plan: Stripe's checkout for Pro or Founding Pro (while spots last), or Stripe's
 * billing page once subscribed. The plan itself changes when Stripe confirms the payment.
 */
function Subscribe({ data }: { data: PlanOverview }) {
  const api = useDataApi();
  const [period, setPeriod] = useState<'month' | 'year'>('month');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pro = data.plans.find((p) => p.id === 'pro');
  const billing = data.billing;
  const { startCheckout, openBillingPortal } = api;

  if (!startCheckout || !openBillingPortal || !billing || !pro) {
    return data.plan.id === 'free' || data.onTrial ? (
      <Typography variant="body2" color="text.secondary">
        Online payment is coming soon. Until then, ask us and we will move your account to Pro.
      </Typography>
    ) : null;
  }

  const go = async (key: string, open: () => Promise<string>) => {
    setBusy(key);
    setError(null);
    try {
      window.location.assign(await open());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Stripe could not be reached. Please try again.');
      setBusy(null);
    }
  };
  const yearly = period === 'year';
  const checkout = (plan: 'pro' | 'founding', info: PlanInfo) => {
    trackBeginCheckout({ plan, interval: period, name: info.name, price: yearly ? info.priceYear : info.priceMonth });
    return startCheckout(plan, period);
  };
  const amount = (p: PlanInfo) => (yearly ? `US$${p.priceYear} a year` : `US$${p.priceMonth} a month`);
  const foundingLeft = data.foundingLeft ?? 0;

  if (billing.subscribed) {
    return (
      <Stack spacing={1} sx={{ alignItems: 'flex-start' }}>
        <Typography variant="body2">
          You pay for {billing.plan === 'founding' ? FOUNDING_PLAN.name : pro.name} {billing.interval === 'year' ? 'yearly' : 'monthly'} through Stripe.
          {billing.status === 'past_due' && ' Your last payment did not go through: please update your card.'}
        </Typography>
        <Button variant="outlined" loading={busy === 'portal'} onClick={() => void go('portal', openBillingPortal)}>
          Manage billing
        </Button>
        <Typography variant="caption" color="text.secondary">
          Change your card, see invoices or cancel, on Stripe's secure page.
        </Typography>
        {error && <Alert severity="error">{error}</Alert>}
      </Stack>
    );
  }

  return (
    <Stack spacing={1.5} sx={{ alignItems: 'flex-start' }}>
      <ToggleButtonGroup exclusive size="small" value={period} onChange={(_, v: 'month' | 'year' | null) => v && setPeriod(v)} aria-label="Billing period">
        <ToggleButton value="month" sx={{ textTransform: 'none', px: 2 }}>
          Monthly
        </ToggleButton>
        <ToggleButton value="year" sx={{ textTransform: 'none', px: 2 }}>
          Yearly (2 months free)
        </ToggleButton>
      </ToggleButtonGroup>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
        {foundingLeft > 0 && (
          <Button variant="contained" loading={busy === 'founding'} disabled={Boolean(busy)} onClick={() => void go('founding', () => checkout('founding', FOUNDING_PLAN))}>
            Get Founding Pro: {amount(FOUNDING_PLAN)}
          </Button>
        )}
        <Button variant={foundingLeft > 0 ? 'outlined' : 'contained'} loading={busy === 'pro'} disabled={Boolean(busy)} onClick={() => void go('pro', () => checkout('pro', pro))}>
          Get Pro: {amount(pro)}
        </Button>
      </Stack>
      {foundingLeft > 0 && (
        <Typography variant="body2" color="text.secondary">
          {foundingLeft} of {FOUNDING_SEATS} founding spots left: Pro at half price for as long as you stay subscribed.
        </Typography>
      )}
      <Typography variant="caption" color="text.secondary">
        Secure checkout by Stripe. Cancel anytime from Manage billing.
      </Typography>
      {error && <Alert severity="error">{error}</Alert>}
    </Stack>
  );
}

/** The person's plan, their AI allowance and use, and the plans on offer. */
export function PlanDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const api = useDataApi();
  const [data, setData] = useState<PlanOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const titleId = useId();

  useEffect(() => {
    if (!open || !api.getPlan) return;
    let cancelled = false;
    api
      .getPlan()
      .then((d) => {
        if (!cancelled) {
          setData(d);
          setError(null);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Your plan could not be loaded.');
      });
    return () => {
      cancelled = true;
    };
  }, [open, api, attempt]);

  const onFree = data?.plan.id === 'free';

  return (
    <Dialog open={open} onClose={onClose} aria-labelledby={titleId} fullWidth maxWidth="sm">
      <DialogTitle id={titleId}>Plan & usage</DialogTitle>
      <DialogContent>
        {error ? (
          <ErrorState message={error} onRetry={() => setAttempt((n) => n + 1)} />
        ) : !data ? (
          <LoadingState label="Loading your plan" rows={3} />
        ) : (
          <Stack spacing={3}>
            {data.onTrial && data.trialEndsAt && (
              <Alert severity="info">
                You are trying {data.plan.name} free: {daysUntil(data.trialEndsAt)} days left, until {dayFmt.format(new Date(data.trialEndsAt))}. After that you move
                to the Free plan unless you upgrade. No card needed.
              </Alert>
            )}
            {onFree && data.trialEndsAt && <Alert severity="info">Your free trial of Pro ended on {dayFmt.format(new Date(data.trialEndsAt))}. You are on the Free plan.</Alert>}

            <Stack spacing={2}>
              <Typography variant="h3" component="h3">
                Your AI coach allowance
              </Typography>
              <Meter label="AI questions this month" used={data.usage.aiMonth} limit={data.plan.aiPerMonth} resets={`on ${dayFmt.format(new Date(data.resets.month))}`} />
              <Meter label="AI questions today" used={data.usage.aiToday} limit={data.plan.aiPerDay} resets="tomorrow" />
            </Stack>

            <Stack spacing={1.5}>
              <Typography variant="h3" component="h3">
                Plans
              </Typography>
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                {(data.plan.id === 'founding' ? [...data.plans, data.plan] : data.plans).map((p) => (
                  <PlanCard key={p.id} plan={p} current={p.id === data.plan.id && !data.onTrial} />
                ))}
              </Stack>
              <Subscribe data={data} />
            </Stack>
          </Stack>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} variant="contained">
          Close
        </Button>
      </DialogActions>
    </Dialog>
  );
}
