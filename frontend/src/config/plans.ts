/**
 * The plans as the public homepage shows them, before anyone signs in. The server decides what
 * applies (backend/src/ideaboard_core/plans.py); a backend test (test_plans.py) fails if these
 * numbers drift from it. Signed in, the app shows the server's own figures (Plan & usage).
 */

/** Length of the free Pro trial. */
export const TRIAL_DAYS = 7;

export interface PublicPlan {
  id: 'free' | 'pro';
  name: string;
  blurb: string;
  /** US dollars. */
  priceMonth: number;
  priceYear: number;
  aiPerMonth: number;
  aiPerDay: number;
}

export const PUBLIC_PLANS: PublicPlan[] = [
  { id: 'free', name: 'Free', blurb: 'Every desk feature, with a taste of the AI coach.', priceMonth: 0, priceYear: 0, aiPerMonth: 30, aiPerDay: 5 },
  { id: 'pro', name: 'Pro', blurb: 'Every desk feature, and the AI coach as often as you need it.', priceMonth: 12, priceYear: 120, aiPerMonth: 600, aiPerDay: 50 },
];
