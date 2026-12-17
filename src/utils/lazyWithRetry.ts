import React from 'react';

const RELOAD_COOLDOWN_MS = 15_000;
const RELOAD_TS_KEY = 'cpm:lazy-reload-ts';
const PENDING_TAB_KEY = 'cpm:pending-tab';

const DYNAMIC_IMPORT_ERROR_PATTERNS = [
  'failed to fetch dynamically imported module',
  'importing a module script failed',
  'error loading dynamically imported module',
  'loading chunk',
  'loading css chunk',
  'unable to preload css',
];

export function isDynamicImportError(error: unknown): boolean {
  if (!error) return false;
  const message =
    error instanceof Error
      ? `${error.name} ${error.message}`
      : typeof error === 'string'
        ? error
        : String(error);
  const lower = message.toLowerCase();
  return DYNAMIC_IMPORT_ERROR_PATTERNS.some((pattern) => lower.includes(pattern));
}

export function consumePendingReloadTab(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const tab = window.sessionStorage.getItem(PENDING_TAB_KEY);
    if (tab) {
      window.sessionStorage.removeItem(PENDING_TAB_KEY);
      return tab;
    }
  } catch {
    // Ignore storage access failures in restricted contexts
  }
  return null;
}

export function canAttemptDynamicImportReload(now = Date.now()): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const rawTs = window.sessionStorage.getItem(RELOAD_TS_KEY);
    const lastTs = rawTs ? Number(rawTs) : 0;
    if (Number.isFinite(lastTs) && lastTs > 0 && now - lastTs < RELOAD_COOLDOWN_MS) {
      return false;
    }
    window.sessionStorage.setItem(RELOAD_TS_KEY, String(now));
    return true;
  } catch {
    return false;
  }
}

export function lazyWithRetry<T extends React.ComponentType<any>>(
  importer: () => Promise<{ default: T }>,
  tabId?: string
): React.LazyExoticComponent<T> {
  return React.lazy(async () => {
    try {
      return await importer();
    } catch (error) {
      if (isDynamicImportError(error) && canAttemptDynamicImportReload()) {
        if (tabId && typeof window !== 'undefined') {
          try {
            window.sessionStorage.setItem(PENDING_TAB_KEY, tabId);
          } catch {
            // Ignore storage access failures
          }
        }
        window.location.reload();
        // Keep Suspense pending while browser reloads so ErrorBoundary does not flash
        return new Promise<{ default: T }>(() => {});
      }
      throw error;
    }
  });
}
