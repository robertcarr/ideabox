/** The admin area's API (backend/functions/admin): only members of the platform-admins group may call it. */
import type { ApiClient } from './http';

export type AccountState = 'paid' | 'comped' | 'trial' | 'free' | 'new';

export interface DayActivity {
  date: string;
  active: number;
  logins: number;
  aiCalls: number;
  aiQuestions: number;
  aiPreviews: number;
  aiFailures: number;
  inputTokens: number;
  outputTokens: number;
  errors: number;
}

export interface Feedback {
  id: string;
  userId: string;
  rating: number;
  kind: 'suggestion' | 'missing' | 'problem' | 'praise';
  message: string;
  createdAt: string;
  view?: string;
  appVersion?: string;
}

export interface Overview {
  generatedAt: string;
  censusAt: string;
  days: number;
  accounts: Record<AccountState | 'total' | 'disabled', number>;
  revenue: { mrr: number; arr: number; subscriptions: Record<string, number>; pastDue: number; currency: string };
  founding: { seats: number; taken: number; left: number };
  signups: { series: { date: string; count: number }[]; total: number; previous: number };
  activity: DayActivity[];
  support: { total: number; problems: number; averageRating: number | null; recent: Feedback[] };
  content: { ideas: number; items: number; widgets: { kind: string; count: number }[] };
}

export type Series = (number | null)[];

export interface FunctionStats {
  name: string;
  invocations: number;
  errors: number;
  errorRate: number;
  throttles: number;
  avgMs: number | null;
  p95Ms: number | null;
  maxMs: number | null;
  peakConcurrency: number | null;
  series: { invocations: Series; errors: Series; p95Ms: Series };
}

export interface ErrorLine {
  time: string;
  function: string;
  message: string;
  errorType?: string | null;
  where?: string | null;
  requestId?: string | null;
  trace?: string | null;
}

export interface Backend {
  generatedAt: string;
  hours: number;
  periodSeconds: number;
  times: string[];
  functions: FunctionStats[];
  api: {
    requests: number;
    errors4xx: number;
    errors5xx: number;
    p50Ms: number | null;
    p95Ms: number | null;
    series: { requests: Series; errors5xx: Series; p95Ms: Series };
  };
  database: { readUnits: number; writeUnits: number; throttles: number };
  email: { send: number; delivery: number; bounce: number; complaint: number; reject: number };
  signIns: { signIns: number; tokenRefreshes: number };
  recentErrors: ErrorLine[];
  alerts: { level: 'critical' | 'warning'; message: string }[];
  problems: string[];
  config: {
    stage: string;
    version: string;
    aiProvider: string;
    aiModel: string;
    aiFallbackModel: string;
    aiDailyQuestions: number;
    region: string;
  };
}

export interface RouteStats {
  route: string;
  requests: number;
  avgMs: number;
  p95Ms: number;
  errors5xx: number;
  errors4xx: number;
}

export interface AdminUser {
  id: string;
  username: string;
  email: string;
  name: string;
  picture: string;
  signedUpWith: 'Google' | 'email';
  enabled: boolean;
  status: string;
  createdAt: string | null;
  state: AccountState;
  plan: string | null;
  planName: string;
  interval?: 'month' | 'year';
  mrr: number;
  billingStatus?: string;
  customerId?: string | null;
  trialEndsAt?: string | null;
  planSet?: boolean;
  admin: boolean;
  onboardedAt?: string | null;
  lastSeenAt?: string | null;
  ideas: number;
  items: number;
  aiThisMonth: number;
}

const put = (body: unknown): RequestInit => ({ method: 'PUT', body: JSON.stringify(body) });
const path = encodeURIComponent;

export function createAdminApi(request: ApiClient) {
  return {
    overview: async (days: number, refresh = false) =>
      (await request<{ overview: Overview }>(`/admin/overview?days=${days}${refresh ? '&refresh=1' : ''}`)).overview,
    backend: async (hours: number) => (await request<{ backend: Backend }>(`/admin/backend?hours=${hours}`)).backend,
    routes: async (hours: number) =>
      (await request<{ routes: { status: string; routes: RouteStats[] } }>(`/admin/backend/routes?hours=${hours}`)).routes,
    users: async (refresh = false) => (await request<{ users: AdminUser[] }>(`/admin/users${refresh ? '?refresh=1' : ''}`)).users,
    feedback: async (days: number) => (await request<{ feedback: Feedback[] }>(`/admin/feedback?days=${days}`)).feedback,
    setAccess: (id: string, enabled: boolean) => request(`/admin/users/${path(id)}/access`, put({ enabled })),
    setAdmin: (id: string, admin: boolean) => request(`/admin/users/${path(id)}/admin`, put({ admin })),
    setPlan: (id: string, plan: 'free' | 'pro' | null) => request(`/admin/users/${path(id)}/plan`, put({ plan })),
  };
}

export type AdminApi = ReturnType<typeof createAdminApi>;

/**
 * Whether the access token says its holder is in the platform-admins group. This only decides what
 * the UI shows: the admin API checks the group itself on every request.
 */
export function isAdminToken(token: string | null | undefined): boolean {
  const payload = token?.split('.')[1];
  if (!payload) return false;
  try {
    const json = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/')));
    const groups = json['cognito:groups'];
    return Array.isArray(groups) && groups.includes('platform-admins');
  } catch {
    return false;
  }
}

const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
const whole = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });
const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });

/** 1,284 below ten thousand; 12.9K and up compact. */
export const fmt = (n: number | null | undefined) => (n == null ? '–' : Math.abs(n) >= 10_000 ? compact.format(n) : whole.format(n));
export const fmtMoney = (n: number) => (n >= 100_000 ? `$${compact.format(n)}` : money.format(n));
export const fmtMs = (n: number | null | undefined) => (n == null ? '–' : n >= 1000 ? `${(n / 1000).toFixed(1)} s` : `${Math.round(n)} ms`);

export function fmtWhen(iso: string | null | undefined, now: number = Date.now()): string {
  if (!iso) return '–';
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) return '–';
  const mins = Math.round((now - t.getTime()) / 60_000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  if (mins < 60 * 24) return `${Math.round(mins / 60)} h ago`;
  if (mins < 60 * 24 * 14) return `${Math.round(mins / 1440)} d ago`;
  return t.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}
