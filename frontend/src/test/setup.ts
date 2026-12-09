import '@testing-library/jest-dom/vitest';
import 'fake-indexeddb/auto';
import { cleanup } from '@testing-library/react';
import { afterEach, beforeEach } from 'vitest';
import { setLatency } from '../lib/api';
import { installPlugins } from '../plugins';

installPlugins();

beforeEach(() => {
  localStorage.clear();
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
