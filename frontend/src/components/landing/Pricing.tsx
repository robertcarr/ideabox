import CheckIcon from '@mui/icons-material/Check';
import { Box, Button, Chip, LinearProgress, Stack, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import { useId, useState } from 'react';
import { FOUNDING_PLAN, FOUNDING_SEATS, PUBLIC_PLANS, TRIAL_DAYS, type PublicPlan } from '../../config/plans';
import { useFoundingSpots, type FoundingSpots } from '../../hooks/useFoundingOffer';

type Billing = 'month' | 'year';

const FEATURES: Record<'free' | 'pro', string[]> = {
  free: [
    'Unlimited ideas, each with its own desk',
    'Every widget: notes, to-dos, goals, sketches, sheets, links and more',
    'Target dates, priorities, colors and tags',
  ],
  pro: ['Everything in Free', '20 times the AI coaching of Free', 'Room to ask about every idea, every day'],
};

function PriceLine({ plan, billing }: { plan: PublicPlan; billing: Billing }) {
  if (plan.priceMonth === 0) {
    return (
      <Stack direction="row" spacing={1} sx={{ alignItems: 'baseline' }}>
        <Typography sx={{ fontSize: '2.5rem', fontWeight: 700, lineHeight: 1 }}>US$0</Typography>
        <Typography color="text.secondary">forever</Typography>
      </Stack>
    );
  }
  const yearly = billing === 'year';
  return (
    <Stack spacing={0.5}>
      <Stack direction="row" spacing={1} sx={{ alignItems: 'baseline' }}>
        <Typography sx={{ fontSize: '2.5rem', fontWeight: 700, lineHeight: 1 }}>US${yearly ? plan.priceYear : plan.priceMonth}</Typography>
        <Typography color="text.secondary">{yearly ? 'a year' : 'a month'}</Typography>
      </Stack>
      <Typography variant="body2" color="text.secondary">
        {yearly
          ? `That's US$${Math.round((plan.priceYear / 12) * 100) / 100} a month, billed yearly.`
          : `Or US$${plan.priceYear} a year, two months free.`}
      </Typography>
    </Stack>
  );
}

/**
 * The founding offer: Pro at half price for the first subscribers, for as long as they stay
 * subscribed. The count of spots left is the server's real one; without it, no count is shown.
 * Once every spot is taken, the offer is not shown at all.
 */
export function FoundingOffer({ spots }: { spots: FoundingSpots | null }) {
  if (spots && spots.left <= 0) return null;
  const pro = PUBLIC_PLANS.find((p) => p.id === 'pro')!;
  return (
    <Stack
      component="aside"
      aria-labelledby="founding-title"
      spacing={1.5}
      sx={{ width: '100%', p: { xs: 2.5, md: 3 }, borderRadius: 3, border: 2, borderColor: 'primary.main', borderStyle: 'dashed', bgcolor: 'background.default' }}
    >
      <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
        <Chip size="small" color="primary" label="Founding members" />
        <Typography id="founding-title" variant="h3" component="h3" sx={{ fontSize: '1.25rem' }}>
          50% off Pro, for life
        </Typography>
      </Stack>
      <Typography>
        The first {FOUNDING_SEATS} people to subscribe pay <strong>US${FOUNDING_PLAN.priceMonth} a month</strong> or <strong>US${FOUNDING_PLAN.priceYear} a year</strong>{' '}
        instead of US${pro.priceMonth} or US${pro.priceYear}, for as long as they stay subscribed. Start with the free trial and claim your spot when you
        subscribe.
      </Typography>
      {spots && (
        <Stack spacing={0.75}>
          <Typography variant="body2" sx={{ fontWeight: 600 }}>
            {spots.left} of {spots.seats} founding spots left
          </Typography>
          <LinearProgress
            variant="determinate"
            value={(spots.taken / spots.seats) * 100}
            aria-label="Founding spots taken"
            aria-valuetext={`${spots.taken} of ${spots.seats} taken`}
            sx={{ height: 8, borderRadius: 4, maxWidth: 420 }}
          />
        </Stack>
      )}
    </Stack>
  );
}

/**
 * The plans on the public homepage: Free and Pro side by side, monthly or yearly prices, and a way
 * to start. Pro is offered as the free trial every new account begins with.
 */
export function Pricing({ local, onStart }: { local: boolean; onStart: () => void }) {
  const [billing, setBilling] = useState<Billing>('month');
  const billingId = useId();
  const spots = useFoundingSpots();

  return (
    <Box
      component="section"
      id="pricing"
      aria-labelledby="pricing-title"
      sx={{ bgcolor: 'background.paper', borderBlock: 1, borderColor: 'desk.line', py: { xs: 8, md: 10 }, scrollMarginTop: 16 }}
    >
      <Stack spacing={4} sx={{ maxWidth: 920, mx: 'auto', px: { xs: 2.5, md: 4 }, alignItems: 'center' }}>
        <Stack spacing={1} sx={{ textAlign: 'center', alignItems: 'center' }}>
          <Typography id="pricing-title" variant="h1" component="h2" sx={{ fontSize: '2rem' }}>
            Simple pricing
          </Typography>
          <Typography color="text.secondary" sx={{ fontSize: '1.0625rem', maxWidth: 560 }}>
            Start with {TRIAL_DAYS} days of Pro, free. No card needed. After that, stay on Free or keep Pro.
          </Typography>
        </Stack>

        <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center' }}>
          <Typography id={billingId} variant="label" color="text.secondary">
            Billing
          </Typography>
          <ToggleButtonGroup exclusive size="small" value={billing} onChange={(_, b: Billing | null) => b && setBilling(b)} aria-labelledby={billingId}>
            <ToggleButton value="month" sx={{ textTransform: 'none', px: 2 }}>
              Monthly
            </ToggleButton>
            <ToggleButton value="year" sx={{ textTransform: 'none', px: 2, gap: 1 }}>
              Yearly
              <Box component="span" sx={{ typography: 'caption', fontWeight: 700, color: 'primary.dark', bgcolor: 'primary.light', px: 0.75, borderRadius: 1 }}>
                2 months free
              </Box>
            </ToggleButton>
          </ToggleButtonGroup>
        </Stack>

        <FoundingOffer spots={spots} />

        <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0, width: '100%', display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(2, minmax(0, 1fr))' }, gap: 3 }}>
          {PUBLIC_PLANS.map((plan) => {
            const pro = plan.id === 'pro';
            return (
              <Stack
                component="li"
                key={plan.id}
                aria-labelledby={`plan-${plan.id}`}
                spacing={2.5}
                sx={{
                  p: { xs: 3, md: 4 },
                  borderRadius: 3,
                  border: pro ? 2 : 1,
                  borderColor: pro ? 'primary.main' : 'desk.line',
                  bgcolor: 'background.default',
                  boxShadow: pro ? 3 : 0,
                }}
              >
                <Stack spacing={1}>
                  <Stack direction="row" spacing={1} sx={{ alignItems: 'center', justifyContent: 'space-between' }}>
                    <Typography id={`plan-${plan.id}`} variant="h3" component="h3" sx={{ fontSize: '1.375rem' }}>
                      {plan.name}
                    </Typography>
                    {pro && <Chip size="small" color="primary" label={`${TRIAL_DAYS}-day free trial`} />}
                  </Stack>
                  <Typography color="text.secondary">{plan.blurb}</Typography>
                </Stack>
                <PriceLine plan={plan} billing={billing} />
                <Box
                  component="ul"
                  aria-label={`What ${plan.name} includes`}
                  sx={{ listStyle: 'none', m: 0, p: 0, display: 'grid', gap: 1.25, '& li': { display: 'flex', gap: 1, alignItems: 'flex-start' } }}
                >
                  <li>
                    <CheckIcon fontSize="small" color="primary" aria-hidden="true" sx={{ mt: 0.25 }} />
                    <span>
                      <strong>
                        {plan.aiPerMonth} AI coach questions a month
                      </strong>{' '}
                      (up to {plan.aiPerDay} a day)
                    </span>
                  </li>
                  {FEATURES[plan.id as 'free' | 'pro'].map((f) => (
                    <li key={f}>
                      <CheckIcon fontSize="small" color="primary" aria-hidden="true" sx={{ mt: 0.25 }} />
                      <span>{f}</span>
                    </li>
                  ))}
                </Box>
                <Box sx={{ flex: 1 }} />
                {local ? (
                  <Button variant={pro ? 'contained' : 'outlined'} size="large" href="/">
                    Open the app
                  </Button>
                ) : (
                  <Button variant={pro ? 'contained' : 'outlined'} size="large" onClick={onStart}>
                    {pro ? `Try Pro free for ${TRIAL_DAYS} days` : 'Start free'}
                  </Button>
                )}
              </Stack>
            );
          })}
        </Box>

        <Typography variant="body2" color="text.secondary" sx={{ textAlign: 'center', maxWidth: 620 }}>
          Prices in US dollars. Every new account starts on Pro for {TRIAL_DAYS} days with no card; afterwards it moves to Free unless you choose Pro. Cancel
          anytime.
        </Typography>
      </Stack>
    </Box>
  );
}
