/** Analytics via Google Tag Manager: off without a container id, never in the admin area, no private data. */
import { afterEach, describe, expect, it } from 'vitest';
import { initAnalytics, resetAnalytics, safeLocation, trackBeginCheckout, trackPage, trackPurchase, trackSignUp } from './lib/analytics';

const gtmScripts = () => [...document.head.querySelectorAll('script')].filter((s) => s.src.includes('googletagmanager.com'));
const events = () => (window.dataLayer ?? []).filter((e) => e.event && e.event !== 'gtm.js');

afterEach(() => {
  resetAnalytics();
  gtmScripts().forEach((s) => s.remove());
  sessionStorage.clear();
});

describe('analytics', () => {
  it('does nothing without a container id', () => {
    expect(initAnalytics('', '/')).toBe(false);
    trackPage('homepage');
    trackSignUp();
    expect(window.dataLayer).toBeUndefined();
    expect(gtmScripts()).toHaveLength(0);
  });

  it('never loads in the admin area', () => {
    expect(initAnalytics('GTM-TEST', '/admin/people')).toBe(false);
    expect(gtmScripts()).toHaveLength(0);
  });

  it('loads Tag Manager once and pushes page views without idea details', () => {
    expect(initAnalytics('GTM-TEST', '/')).toBe(true);
    expect(initAnalytics('GTM-TEST', '/')).toBe(true);
    expect(gtmScripts().map((s) => s.src)).toEqual(['https://www.googletagmanager.com/gtm.js?id=GTM-TEST']);
    trackPage('app-idea');
    expect(events()).toEqual([expect.objectContaining({ event: 'page_view', page_path: '/app/idea', page_title: 'Idea desk' })]);
  });

  it('keeps campaign tags but drops sign-in secrets from the address', () => {
    expect(safeLocation('https://floatyard.net/?utm_source=reddit&gclid=abc&code=secret&state=xyz#top')).toBe(
      'https://floatyard.net/?utm_source=reddit&gclid=abc',
    );
  });

  it('reports a purchase once, with the plan and price chosen at checkout', () => {
    initAnalytics('GTM-TEST', '/');
    trackBeginCheckout({ plan: 'founding', interval: 'year', name: 'Founding Pro', price: 60 });
    trackPurchase();
    trackPurchase(); // a reload of the return page
    const [begin, purchase, ...rest] = events();
    expect(rest).toEqual([]);
    expect(begin).toMatchObject({ event: 'begin_checkout', ecommerce: { currency: 'USD', value: 60 } });
    expect(purchase).toMatchObject({
      event: 'purchase',
      ecommerce: { currency: 'USD', value: 60, items: [{ item_id: 'founding_year', item_name: 'Founding Pro (yearly)', price: 60, quantity: 1 }] },
    });
    expect(String((purchase.ecommerce as { transaction_id: string }).transaction_id)).toMatch(/^fy-/);
  });

  it('reports no purchase for a return without a checkout in this tab', () => {
    initAnalytics('GTM-TEST', '/');
    trackPurchase();
    expect(events()).toEqual([]);
  });
});
