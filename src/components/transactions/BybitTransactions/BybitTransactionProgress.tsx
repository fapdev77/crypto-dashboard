import React from 'react';
import { RefreshCw, Database } from 'lucide-react';
import { AppTooltip } from '../../ui/Tooltip';
import { useTranslation } from 'react-i18next';
import { formatValue } from '../../../utils/formatters';

interface BybitTransactionProgressProps {
  isSyncing: boolean;
  progress: { pct: number; records: number } | null;
}

export function BybitTransactionProgress({ isSyncing, progress }: BybitTransactionProgressProps) {
  const { t } = useTranslation();
  if (!isSyncing) return null;

  const pct = progress ? Math.round(progress.pct) : 0;
  const records = progress?.records || 0;

  return (
    <AppTooltip
      description={t('transactions.bybit.progressTooltip', 'Progress of the Bybit transaction log backfill. Syncs up to 2 years of data progressively.')}
      rows={[
        { label: t('transactions.common.filtering', 'Progress'), value: `${pct}%` },
        { label: t('transactions.common.recordsSaved', 'Records Saved'), value: formatValue(records, 0) },
        { label: t('transactions.common.status', 'Status'), value: pct >= 100 ? t('transactions.common.complete', 'Complete') : t('transactions.common.inProgress', 'In Progress') },
      ]}
    >
      <div className="flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-md border border-accent/30 bg-accent/10 text-accent font-medium select-none">
        <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
        <span>{t('transactions.common.syncing', 'Syncing')}</span>
        <span className="font-mono">{pct}%</span>
        <span className="text-accent/70">·</span>
        <Database className="w-3 h-3 shrink-0" />
        <span className="font-mono tabular-nums">{formatValue(records, 0)} {t('transactions.common.rec', 'rec')}</span>
      </div>
    </AppTooltip>
  );
}
