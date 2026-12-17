/**
 * Analytics through Google Tag Manager (VITE_GTM_ID, set per stage; see docs/DEPLOY.md, *Analytics*).
 *
 * The site only pushes events to GTM's data layer; which tags they feed (GA4, Google Ads conversions)
 * is set up in Tag Manager. Pushed here, and nothing else:
 *   page_view       {page_path, page_title, page_location}: the homepage ("/"), Home ("/app/home") or an
 *                   idea's desk ("/app/idea"). Never an idea's id or title.
 *   sign_in_start   a sign-in or sign-up button was pressed
 *   login           someone came back signed in
 *   sign_up         a new account was set up (once per account; the server says when)
 *   begin_checkout  / purchase   GA4 ecommerce, with the plan and its list price
 * No names, emails, idea content or user ids are ever sent. The admin area never loads GTM.
 *
 * Without an id (local development, tests, dev), nothing loads and every call does nothing.
 */

type DataLayerEvent = Record<string, unknown>;

declare global {
  interface Window {
    dataLayer?: DataLayerEvent[];
  }
}

const GTM_ID = /^GTM-[A-Z0-9]+$/.test(import.meta.env.VITE_GTM_ID ?? '') ? (import.meta.env.VITE_GTM_ID as string) : '';
const CHECKOUT_KEY = 'ideaboard:v1:checkout';
// Sign-in callback parameters: never sent anywhere.
const PRIVATE_PARAMS = ['code', 'state', 'session_state', 'error', 'error_description'];

let active = false;

/** Loads Tag Manager, once, unless there is no container id or this is the admin area. */
export function initAnalytics(id: string = GTM_ID, path: string = window.location.pathname): boolean {
  if (active) return true;
  if (!id || path === '/admin' || path.startsWith('/admin/')) return false;
  window.dataLayer = window.dataLayer ?? [];
  window.dataLayer.push({ 'gtm.start': Date.now(), event: 'gtm.js' });
  const script = document.createElement('script');
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(id)}`;
  document.head.appendChild(script);
  active = true;
  return true;
}

/** For tests. */
export function resetAnalytics(): void {
  active = false;
  lastPage = { key: '', at: 0 };
  delete window.dataLayer;
}

function push(event: DataLayerEvent): void {
  if (active) window.dataLayer?.push(event);
}

/** The address without sign-in secrets; campaign tags (utm_*, gclid) stay, for ad attribution. */
export function safeLocation(href: string = window.location.href): string {
  const url = new URL(href);
  PRIVATE_PARAMS.forEach((p) => url.searchParams.delete(p));
  url.hash = '';
  return url.toString();
}

export type PageName = 'homepage' | 'app-home' | 'app-idea';
const PAGES: Record<PageName, { path: string; title: string }> = {
  homepage: { path: '/', title: 'Homepage' },
  'app-home': { path: '/app/home', title: 'Home' },
  'app-idea': { path: '/app/idea', title: 'Idea desk' },
};

let lastPage = { key: '', at: 0 };

export function trackPage(page: PageName): void {
  const { path, title } = PAGES[page];
  const location = safeLocation();
  // The same page twice within a second is one view (React runs effects twice in development).
  const key = `${path} ${location}`;
  if (key === lastPage.key && Date.now() - lastPage.at < 1000) return;
  lastPage = { key, at: Date.now() };
  push({ event: 'page_view', page_path: path, page_title: title, page_location: location });
}

export function trackSignInStart(where: string): void {
  push({ event: 'sign_in_start', cta_location: where });
}

export function trackLogin(): void {
  push({ event: 'login' });
}

export function trackSignUp(): void {
  push({ event: 'sign_up' });
}

export interface CheckoutItem {
  plan: 'pro' | 'founding';
  interval: 'month' | 'year';
  name: string;
  /** US dollars, the list price for the interval. */
  price: number;
}

const ecommerce = (item: CheckoutItem) => ({
  currency: 'USD',
  value: item.price,
  items: [{ item_id: `${item.plan}_${item.interval}`, item_name: `${item.name} (${item.interval === 'year' ? 'yearly' : 'monthly'})`, price: item.price, quantity: 1 }],
});

/** Checkout is starting; remembered so the purchase can be reported when Stripe sends the person back. */
export function trackBeginCheckout(item: CheckoutItem): void {
  if (!active) return;
  sessionStorage.setItem(CHECKOUT_KEY, JSON.stringify(item));
  push({ ecommerce: null });
  push({ event: 'begin_checkout', ecommerce: ecommerce(item) });
}

/** Stripe sent the person back after paying: reports the purchase started in this tab, once. */
export function trackPurchase(): void {
  const saved = sessionStorage.getItem(CHECKOUT_KEY);
  sessionStorage.removeItem(CHECKOUT_KEY);
  if (!active || !saved) return;
  try {
    const item = JSON.parse(saved) as CheckoutItem;
    push({ ecommerce: null });
    push({ event: 'purchase', ecommerce: { transaction_id: `fy-${Date.now().toString(36)}`, ...ecommerce(item) } });
  } catch {
    // A damaged note is not worth an error.
  }
}
