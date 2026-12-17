import { Alert, Snackbar } from '@mui/material';
import { useEffect, useState } from 'react';
import { trackPurchase } from '../../lib/analytics';

type Outcome = 'done' | 'cancelled';

/** Reads ?billing=done|cancelled (Stripe's checkout sends people back with it) once, and tidies the address. */
function readOutcome(): Outcome | null {
  const params = new URLSearchParams(window.location.search);
  const value = params.get('billing');
  if (value !== 'done' && value !== 'cancelled') return null;
  params.delete('billing');
  const rest = params.toString();
  window.history.replaceState(null, '', `${window.location.pathname}${rest ? `?${rest}` : ''}${window.location.hash}`);
  return value;
}

/** A short note after Stripe's checkout: thanks, or that nothing was charged. */
export function BillingReturnNotice() {
  const [outcome, setOutcome] = useState<Outcome | null>(readOutcome);
  // Reported once: the checkout note is removed as it is read.
  const paid = outcome === 'done';
  useEffect(() => {
    if (paid) trackPurchase();
  }, [paid]);
  return (
    <Snackbar open={Boolean(outcome)} autoHideDuration={9000} onClose={() => setOutcome(null)} anchorOrigin={{ vertical: 'top', horizontal: 'center' }}>
      <Alert severity={outcome === 'done' ? 'success' : 'info'} onClose={() => setOutcome(null)} variant="filled">
        {outcome === 'done'
          ? 'Thank you for subscribing! Your plan updates within a few seconds; see Plan & usage in your account menu.'
          : 'Checkout was cancelled. Nothing was charged.'}
      </Alert>
    </Snackbar>
  );
}
