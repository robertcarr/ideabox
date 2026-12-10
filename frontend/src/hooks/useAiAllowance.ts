import { useEffect, useState } from 'react';
import { useDataApi } from './dataApi';

export interface AiAllowance {
  left: number;
  perMonth: number;
  planName: string;
  onTrial: boolean;
}

/**
 * How many AI questions are left this month on the person's plan, or null without plans (local use)
 * or before it has loaded. Loads again whenever `refreshKey` changes (e.g. after each answer).
 */
export function useAiAllowance(refreshKey: unknown): AiAllowance | null {
  const { getPlan } = useDataApi();
  const [allowance, setAllowance] = useState<AiAllowance | null>(null);

  useEffect(() => {
    if (!getPlan) return;
    let cancelled = false;
    getPlan()
      .then((p) => {
        if (cancelled) return;
        const perMonth = p.plan.aiPerMonth;
        setAllowance({ left: Math.max(0, perMonth - p.usage.aiMonth), perMonth, planName: p.plan.name, onTrial: p.onTrial });
      })
      .catch(() => {
        // The allowance is a hint; the question itself reports a used-up allowance.
      });
    return () => {
      cancelled = true;
    };
  }, [getPlan, refreshKey]);

  return allowance;
}
