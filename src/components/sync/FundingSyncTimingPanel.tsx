import React, { useMemo, useCallback, useState, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { useLogStore } from '../../store/logStore';
import { useFundingStore } from '../../store/fundingStore';
import { clearFundingSummariesCache } from '../../services/historyCache';
import { AppTooltip } from '../ui/Tooltip';
import { formatTimeOnly as formatTime, formatTimeUTC, timeAgo } from '../../utils/dateTimeHelper';
import { formatValue } from '../../utils/formatters';
import { useSettingsStore } from '../../store/settingsStore';
import { isHexColorLight } from '../../utils/themeMode';
import { EXCHANGE_COLORS, EXCHANGE_COLORS_LIGHT } from '../analytics/MacroCapitalChart';
import {
  Clock, BarChart3, Zap, AlertTriangle,
  RefreshCw, Database, Play, Loader2, Trash2, Info, Bell,
} from 'lucide-react';

// ── Types ─────────────────────────────────────────────────────────

interface ExchangeTiming {
  name: string;
  synced: number;
  stale: number;
  totalSec: number;
  avgMs: number;
}

interface OverallTiming {
  fetchSec: number;
  writeSec: number;
  totalSec: number;
  symbols: number;
}

// ── Parsing (fallback when persisted data is stale) ───────────────

function parseExchangeLine(msg: string): ExchangeTiming | null {
  const parts = msg.split(' | ');
  if (parts.length < 4) return null;

  const name = parts[0].trim().toLowerCase();
  const syncedMatch = parts[1].match(/(\d+)\s+synced\s*\/\s*(\d+)\s+stale/);
  const totalMatch = parts[2].match(/([\d.]+)s\s+total/);
  const avgMatch = parts[3].match(/(\d+)ms\s+avg/);

  if (!syncedMatch || !totalMatch || !avgMatch) return null;

  return {
    name,
    synced: parseInt(syncedMatch[1], 10),
    stale: parseInt(syncedMatch[2], 10),
    totalSec: parseFloat(totalMatch[1]),
    avgMs: parseInt(avgMatch[1], 10),
  };
}

function parseOverallLine(msg: string): OverallTiming | null {
  const fetchMatch = msg.match(/Fetch:\s*([\d.]+)s/);
  const writeMatch = msg.match(/Write:\s*([\d.]+)s/);
  const totalMatch = msg.match(/Total:\s*([\d.]+)s/);
  const symMatch = msg.match(/(\d+)\s+symbols/);

  if (!fetchMatch || !writeMatch || !totalMatch || !symMatch) return null;

  return {
    fetchSec: parseFloat(fetchMatch[1]),
    writeSec: parseFloat(writeMatch[1]),
    totalSec: parseFloat(totalMatch[1]),
    symbols: parseInt(symMatch[1], 10),
  };
}

// ── Helpers ───────────────────────────────────────────────────────

// ── Hook: live countdown for next scheduled sync ──────────────────

function useCountdown(target: number, nowLabel: string): string {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (target <= 0) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [target]);

  if (target <= 0) return '—';
  const diff = target - now;
  if (diff <= 0) return nowLabel;
  const min = Math.floor(diff / 60_000);
  const sec = Math.floor((diff % 60_000) / 1000);
  if (min > 0) return `${min}m ${sec}s`;
  return `${sec}s`;
}

// ── Component ─────────────────────────────────────────────────────

export function FundingSyncTimingPanel() {
  const { t } = useTranslation();
  const themeMode = useSettingsStore(state => state.themeMode);
  const customTokens = useSettingsStore(state => state.customThemeTokens);
  const isLight =
    themeMode === 'light' ||
    themeMode === 'wise-light' ||
    (themeMode === 'custom' && isHexColorLight(customTokens.canvas));
  const exchangePalette = isLight ? EXCHANGE_COLORS_LIGHT : EXCHANGE_COLORS;
  const entries = useLogStore(s => s.entries);
  const {
    isSyncing,
    lastSyncPerformance,
    lastExchangeTimings,
    nextFundingTime,
    nextScheduledSyncTime,
  } = useFundingStore();

  const countdown = useCountdown(nextScheduledSyncTime, t('common.now', 'Now'));

  // ── Imminent funding detection ──────────────────────────────────
  // Recomputes on every render (~1s via useCountdown timer)
  const imminentDiff = nextFundingTime - Date.now();
  const isFundingImminent5min = nextFundingTime > 0 && imminentDiff > 0 && imminentDiff < 5 * 60 * 1000;
  const imminent1min = nextFundingTime > 0 && imminentDiff > 0 && imminentDiff < 60 * 1000;

  // Ref to show the 1-minute toast only once per funding cycle
  const fundingToastShownRef = useRef<number>(0);
  useEffect(() => {
    // Reset when nextFundingTime changes to a new cycle
    if (fundingToastShownRef.current !== nextFundingTime) {
      if (imminent1min) {
        fundingToastShownRef.current = nextFundingTime;
        toast(
          t('settings.fundingTiming.imminentWarningToast', '🔔 Funding settlement in less than 1 minute! Auto-sync will trigger shortly at {{time}}.', { time: formatTime(nextScheduledSyncTime) }),
          {
            id: 'funding-imminent',
            duration: 8000,
            icon: '⏰',
            style: {
              background: 'var(--elevated)',
              color: 'var(--tone-amber)',
              border: '1px solid color-mix(in srgb, var(--tone-amber) 35%, transparent)',
            },
          },
        );
      }
    }
  }, [nextFundingTime, imminent1min, nextScheduledSyncTime, t]);

  // ── Local loading state ─────────────────────────────────────────
  const [isClearing, setIsClearing] = useState(false);

  // ── Run sync handler ────────────────────────────────────────────
  const handleRunSync = useCallback(() => {
    toast.success(t('settings.fundingTiming.syncStartToast', 'Starting funding rate sync...'), { id: 'funding-sync-start' });
    // Reset the sync guard so forceSync bypasses the interval check.
    useFundingStore.getState().setLastHistoryFetch(0);
    // The useFundingSync hook listens for this event and calls forceSync().
    window.dispatchEvent(new CustomEvent('funding-cache-cleared'));
  }, [t]);

  // ── Clear cache + sync handler ──────────────────────────────────
  const handleClearAndSync = useCallback(async () => {
    toast.success(t('settings.fundingTiming.clearSyncToast', 'Clearing funding cache and starting fresh sync...'), { id: 'funding-clear-sync' });
    setIsClearing(true);
    try {
      await clearFundingSummariesCache();
      useFundingStore.getState().setLastHistoryFetch(0);
      window.dispatchEvent(new CustomEvent('funding-cache-cleared'));
    } catch (err: any) {
      toast.error(t('toasts.fundingCacheClearFailed', 'Failed to clear funding cache: {{error}}', { error: err?.message || 'Unknown error' }), { id: 'err-funding-clear-sync' });
    } finally {
      setIsClearing(false);
    }
  }, [t]);

  // ── Merge persisted data (primary) + live log entries (fallback) ──
  const { exchangeTimings, overallTiming, lastSyncTime } = useMemo(() => {
    // 1. Start with persisted data from store (survives page reload)
    const exchanges: ExchangeTiming[] = (lastExchangeTimings || []).map(ex => ({
      name: ex.name,
      synced: ex.synced,
      stale: ex.stale,
      totalSec: ex.totalSec,
      avgMs: ex.avgMs,
    }));

    let overall: OverallTiming | null = null;
    let last: number = 0;

    if (lastSyncPerformance) {
      overall = {
        fetchSec: lastSyncPerformance.fetchSec,
        writeSec: lastSyncPerformance.writeSec,
        totalSec: lastSyncPerformance.totalSec,
        symbols: lastSyncPerformance.symbols,
      };
      last = lastSyncPerformance.timestamp;
    }

    // 2. Override with live log entries if they contain newer data
    //    (log entries are more recent than persisted data during a session)
    const timingEntries = entries.filter(e => e.source === 'FundingTiming');
    const liveExchanges: ExchangeTiming[] = [];
    let liveOverall: OverallTiming | null = null;
    let liveLast: number = 0;

    for (let i = timingEntries.length - 1; i >= 0; i--) {
      const e = timingEntries[i];
      if (e.level === 'INFO') {
        const parsed = parseExchangeLine(e.message);
        if (parsed && !liveExchanges.find(x => x.name === parsed.name)) {
          liveExchanges.push(parsed);
        }
      } else if (e.level === 'SYSTEM' && !liveOverall) {
        liveOverall = parseOverallLine(e.message);
        liveLast = e.timestamp;
      }
      if (liveExchanges.length >= 3 && liveOverall && liveLast > 0) break;
    }

    // 3. Use live data if it has a more recent SYSTEM entry (fresh sync this session)
    if (liveOverall && liveLast > last) {
      overall = liveOverall;
      last = liveLast;
      // Only override exchange timings if we have live data
      if (liveExchanges.length > 0) {
        exchanges.length = 0;
        exchanges.push(...liveExchanges);
      }
    }

    return { exchangeTimings: exchanges, overallTiming: overall, lastSyncTime: last };
  }, [entries, lastSyncPerformance, lastExchangeTimings]);

  const hasData = exchangeTimings.length > 0 || overallTiming;

  return (
    <div className="space-y-3">
      <div className="border-t border-line pt-4" />

      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <BarChart3 className="w-4 h-4 text-tone-orange" />
          <AppTooltip description={t('settings.fundingTiming.tooltip', 'Displays real-time and historical performance data for the background synchronization of funding rates.')}>
            <h4 className="text-fg font-medium text-sm cursor-help border-b border-dashed border-fg-muted/50">{t('settings.fundingTiming.title', 'Sync Performance')}</h4>
          </AppTooltip>
        </div>
      </div>
      <div>
        <div className="flex items-center gap-2">
          {/* Clear Cache + Sync button */}
          <AppTooltip description={t('settings.fundingTiming.clearSyncTooltip', 'Clears the local database of historical funding rates and immediately triggers a fresh synchronization.')}>
            <button
              onClick={handleClearAndSync}
              disabled={isClearing || isSyncing}
              className="flex items-center gap-1.5 bg-danger/10 hover:bg-danger/20 disabled:opacity-40 disabled:cursor-not-allowed text-danger border border-danger/20 px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-help"
            >
              {isClearing ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <Trash2 className="w-3 h-3" />
              )}
              {isClearing ? t('common.clearing', 'Clearing...') : t('settings.fundingTiming.clearSync', 'Clear + Sync')}
            </button>
          </AppTooltip>
          {/* Run Sync Now button */}
          <AppTooltip description={t('settings.fundingTiming.runSyncTooltip', 'Manually trigger a background sync of funding rates across all connected exchanges without clearing existing data.')}>
            <button
              onClick={handleRunSync}
              disabled={isSyncing}
              className="flex items-center gap-1.5 bg-orange-500/10 hover:bg-orange-500/20 disabled:opacity-40 disabled:cursor-not-allowed text-tone-orange border border-orange-500/20 px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-help"
            >
              {isSyncing ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <Play className="w-3 h-3" />
              )}
              {isSyncing ? t('common.syncing', 'Syncing...') : t('settings.fundingTiming.runSync', 'Run Sync')}
            </button>
          </AppTooltip>
          {/* Last sync timestamp */}
          {lastSyncTime > 0 && (
            <span className="text-[10px] font-mono text-fg-muted flex items-center gap-1">
              {t('settings.fundingTiming.lastSync', 'Last Sync:')}
              <Clock className="w-3 h-3" />
              {formatTime(lastSyncTime)} ({timeAgo(lastSyncTime)})
            </span>
          )}
        </div>
      </div>

      {/* Next funding → auto-sync countdown */}
      {
        nextScheduledSyncTime > 0 && (
          <div className={`flex items-center justify-between rounded-lg px-3 py-2 border transition-all duration-500 ${isFundingImminent5min
            ? 'bg-tone-amber/5 border-tone-amber/40 ring-1 ring-warning/30 shadow-sm'
            : 'bg-elevated border-line/50'
            }`}>
            <div className="flex flex-col gap-0.5 min-w-0">
              <div className="flex items-center gap-2">
                {isFundingImminent5min ? (
                  <Bell className="w-3.5 h-3.5 text-tone-amber shrink-0 animate-pulse" />
                ) : (
                  <Clock className="w-3.5 h-3.5 text-tone-orange shrink-0" />
                )}
                <span className="text-xs text-fg-muted truncate">
                  📅 {t('settings.fundingTiming.nextFunding', 'Next funding')}{' '}
                  <span className={`font-mono ${isFundingImminent5min ? 'text-tone-amber' : 'text-fg'}`}>
                    {formatTime(nextFundingTime)}
                  </span>
                  {' '}→ {t('settings.fundingTiming.syncTo', 'Sync')}{' '}
                  <span className={`font-mono ${isFundingImminent5min ? 'text-tone-amber' : 'text-tone-orange'}`}>
                    {formatTime(nextScheduledSyncTime)}
                  </span>
                </span>
                <AppTooltip
                  description={isFundingImminent5min
                    ? t('settings.fundingTiming.imminentSettlement', 'Funding settlement is imminent! The auto-sync will trigger approximately 1 minute after the settlement completes.')
                    : t('settings.fundingTiming.autoSyncExplanation', 'Auto-syncs 1 minute after each funding settlement (every 8h) so all exchanges have updated data before fetching.')
                  }
                  rows={[
                    { label: t('settings.fundingTiming.localLabel', 'Local'), value: `${formatTime(nextFundingTime)} → ${formatTime(nextScheduledSyncTime)}` },
                    { label: 'UTC', value: `${formatTimeUTC(nextFundingTime)} → ${formatTimeUTC(nextScheduledSyncTime)}` },
                  ]}
                  side="top"
                  align="start"
                >
                  <span className="cursor-help shrink-0">
                    <Info className={`w-3 h-3 transition-colors ${isFundingImminent5min ? 'text-tone-amber' : 'text-fg-muted hover:text-tone-orange'}`} />
                  </span>
                </AppTooltip>
              </div>
              {/* UTC secondary display */}
              <div className="flex items-center gap-2 pl-6">
                <span className={`text-[10px] font-mono ${isFundingImminent5min ? 'text-tone-amber/80' : 'text-fg-muted'}`}>
                  {formatTimeUTC(nextFundingTime)} UTC → {formatTimeUTC(nextScheduledSyncTime)} UTC
                </span>
              </div>
            </div>
            <span className={`text-xs font-mono px-2 py-0.5 rounded-md font-medium shrink-0 ml-2 transition-colors duration-500 ${isFundingImminent5min
              ? 'text-tone-amber bg-amber-500/15'
              : 'text-tone-orange bg-orange-500/10'
              }`}>
              {isSyncing ? t('common.syncingNow', 'Syncing now') : isFundingImminent5min ? `${t('settings.fundingTiming.fundingIn', 'Funding in')} ${countdown}` : `${t('common.inTime', 'in')} ${countdown}`}
            </span>
          </div>
        )
      }

      {
        !hasData ? (
          <div className="flex items-center gap-2 bg-elevated rounded-lg px-3 py-2.5 border border-line/50">
            <RefreshCw className="w-3.5 h-3.5 text-fg-muted" />
            <span className="text-xs text-fg-muted">
              {t('settings.fundingTiming.noData', 'No sync data yet. Run a Funding sync to see performance metrics.')}
            </span>
          </div>
        ) : (
          <>
            {/* Overall summary */}
            {overallTiming && (
              <div className="bg-elevated rounded-lg p-3 border border-line/50">
                <div className="grid grid-cols-3 gap-3">
                  <AppTooltip description={t('settings.fundingTiming.totalTimeTooltip', 'Total time taken for the complete synchronization process, including fetching from all exchanges and saving to the local database.')}>
                    <div className="text-center cursor-help">
                      <div className="text-lg font-bold text-fg font-mono tabular-nums">
                        {formatValue(overallTiming.totalSec, 1)}s
                      </div>
                      <div className="text-[10px] text-fg-muted font-mono mt-0.5 border-b border-dashed border-fg-muted/50 w-fit mx-auto pb-0.5">{t('settings.fundingTiming.totalTime', 'Total Time')}</div>
                    </div>
                  </AppTooltip>

                  <AppTooltip description={t('settings.fundingTiming.apiFetchTooltip', 'Time spent actively fetching data from exchange APIs.')}>
                    <div className="text-center cursor-help">
                      <div className="text-lg font-bold text-tone-orange font-mono tabular-nums">
                        {formatValue(overallTiming.fetchSec, 1)}s
                      </div>
                      <div className="text-[10px] text-fg-muted font-mono mt-0.5 border-b border-dashed border-fg-muted/50 w-fit mx-auto pb-0.5">{t('settings.fundingTiming.apiFetch', 'API Fetch')}</div>
                    </div>
                  </AppTooltip>

                  <AppTooltip description={t('settings.fundingTiming.dbWriteTooltip', 'Time spent writing the processed data into the local IndexedDB storage.')}>
                    <div className="text-center cursor-help">
                      <div className="text-lg font-bold text-tone-blue font-mono tabular-nums">
                        {formatValue(overallTiming.writeSec, 1)}s
                      </div>
                      <div className="text-[10px] text-fg-muted font-mono mt-0.5 border-b border-dashed border-fg-muted/50 w-fit mx-auto pb-0.5">{t('settings.fundingTiming.dbWrite', 'DB Write')}</div>
                    </div>
                  </AppTooltip>
                </div>
                <div className="flex justify-center mt-2">
                  <AppTooltip description={t('settings.fundingTiming.symbolsSyncedTooltip', 'Total number of trading pairs successfully synced across all connected exchanges.')}>
                    <span className="text-[10px] font-mono tabular-nums text-fg-muted bg-line/50 px-2 py-0.5 rounded cursor-help">
                      {formatValue(overallTiming.symbols, 0)} {t('settings.fundingTiming.symbolsSynced', 'symbols synced')}
                    </span>
                  </AppTooltip>
                </div>
              </div>
            )}

            {/* Per-exchange breakdown */}
            {exchangeTimings.length > 0 && (
              <div className="space-y-1.5">
                {exchangeTimings.map(ex => {
                  const color = exchangePalette[ex.name] || 'var(--fg-muted)';
                  const pct = ex.stale > 0 ? Math.round((ex.synced / ex.stale) * 100) : 0;
                  return (
                    <div key={ex.name} className="flex items-center gap-3 bg-elevated rounded px-3 py-2 border border-line/30">
                      {/* Exchange indicator */}
                      <div
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: color }}
                      />
                      {/* Name */}
                      <span className="text-xs font-bold uppercase text-fg w-14 shrink-0 font-mono">
                        {ex.name}
                      </span>
                      {/* Timing bar */}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 text-[11px] font-mono tabular-nums text-fg-muted">
                          <AppTooltip description={t('settings.fundingTiming.exchangeTotalTimeTooltip', { exchange: ex.name.toUpperCase(), defaultValue: `Total time spent fetching from ${ex.name}.` })}>
                            <span className="cursor-help border-b border-dashed border-fg-muted/50">{formatValue(ex.totalSec, 1)}s</span>
                          </AppTooltip>
                          <span className="text-fg-muted/50">|</span>
                          <AppTooltip description={t('settings.fundingTiming.exchangeSyncedTooltip', 'Number of symbols successfully synced out of the total stale symbols that needed updates.')}>
                            <span className="cursor-help border-b border-dashed border-fg-muted/50">{ex.synced}/{ex.stale}</span>
                          </AppTooltip>
                          <span className="text-fg-muted/50">|</span>
                          <AppTooltip description={t('settings.fundingTiming.exchangeLatencyTooltip', 'Average latency (in milliseconds) per API request batch.')}>
                            <span className="cursor-help border-b border-dashed border-fg-muted/50">
                              {t('settings.fundingTiming.avgLatency', { ms: ex.avgMs, defaultValue: `${ex.avgMs}ms avg` })}
                            </span>
                          </AppTooltip>
                        </div>
                        {/* Mini progress bar */}
                        <div className="mt-1 h-1 bg-line rounded-full overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all duration-500"
                            style={{
                              width: `${Math.min(pct, 100)}%`,
                              backgroundColor: color,
                            }}
                          />
                        </div>
                      </div>
                      {/* Success badge */}
                      <div className="shrink-0">
                        <AppTooltip description={
                          pct >= 80 ? t('settings.fundingTiming.syncHealthGood', 'Healthy sync rate. Most or all stale symbols were successfully updated.') :
                            pct >= 50 ? t('settings.fundingTiming.syncHealthDegraded', 'Degraded sync rate. Some symbols failed to update or hit rate limits.') :
                              t('settings.fundingTiming.syncHealthPoor', 'Poor sync rate. Many symbols failed to update, possibly due to rate limits or API errors.')
                        }>
                          <div className="cursor-help">
                            {pct >= 80 ? (
                              <Zap className="w-3.5 h-3.5 text-success" />
                            ) : pct >= 50 ? (
                              <RefreshCw className="w-3.5 h-3.5 text-tone-yellow" />
                            ) : (
                              <AlertTriangle className="w-3.5 h-3.5 text-danger" />
                            )}
                          </div>
                        </AppTooltip>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Legacy entries indicator */}
            {exchangeTimings.length > 0 && exchangeTimings.length < 3 && (
              <div className="flex items-center gap-1.5 text-[10px] text-fg-muted font-mono tabular-nums">
                <Database className="w-3 h-3" />
                <span>{t('settings.fundingTiming.legacyEntriesIndicator', { count: exchangeTimings.length, defaultValue: `Showing ${exchangeTimings.length}/3 exchanges (recent sync data only)` })}</span>
              </div>
            )}
          </>
        )
      }
    </div >
  );
}
