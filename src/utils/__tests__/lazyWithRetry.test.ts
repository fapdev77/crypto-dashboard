import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  isDynamicImportError,
  canAttemptDynamicImportReload,
  consumePendingReloadTab,
} from '../lazyWithRetry';

describe('lazyWithRetry utilities', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
  });

  it('detects dynamic import and chunk loading errors', () => {
    expect(
      isDynamicImportError(
        new TypeError('Failed to fetch dynamically imported module: https://example.com/HedgePerformance.tsx')
      )
    ).toBe(true);
    expect(isDynamicImportError(new Error('Importing a module script failed.'))).toBe(true);
    expect(isDynamicImportError(new Error('Loading chunk 42 failed.'))).toBe(true);
    expect(isDynamicImportError(new Error('Regular runtime explosion'))).toBe(false);
    expect(isDynamicImportError(null)).toBe(false);
  });

  it('enforces a cooldown on dynamic import reloads to prevent infinite reload loops', () => {
    expect(canAttemptDynamicImportReload(1_000)).toBe(true);
    expect(canAttemptDynamicImportReload(5_000)).toBe(false);
    expect(canAttemptDynamicImportReload(20_000)).toBe(true);
  });

  it('consumes pending reload tab once from sessionStorage', () => {
    window.sessionStorage.setItem('cpm:pending-tab', 'hedge-pro-performance');
    expect(consumePendingReloadTab()).toBe('hedge-pro-performance');
    expect(consumePendingReloadTab()).toBeNull();
  });
});
