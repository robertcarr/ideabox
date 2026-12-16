import '@testing-library/jest-dom/vitest';
import 'fake-indexeddb/auto';
import { cleanup, configure } from '@testing-library/react';
import { afterEach, beforeEach } from 'vitest';
import { setLatency, TOUR_KEY } from '../lib/api';
import { installPlugins } from '../plugins';

installPlugins();

// Whole-app tests render the full demo desk; under parallel load that can take longer than the default 1 s.
configure({ asyncUtilTimeout: 10_000 });

beforeEach(() => {
  localStorage.clear();
  // The first-visit tour would pop up in every whole-app test; tour.test.tsx turns it back on.
  localStorage.setItem(TOUR_KEY, JSON.stringify({ done: true }));
  setLatency(0);
});

afterEach(() => cleanup());

// jsdom lacks these; the editor and MUI expect them.
if (!globalThis.requestAnimationFrame) {
  globalThis.requestAnimationFrame = (cb: FrameRequestCallback) => setTimeout(() => cb(performance.now()), 0) as unknown as number;
}
if (!Element.prototype.getClientRects) {
  Element.prototype.getClientRects = () => [] as unknown as DOMRectList;
}
