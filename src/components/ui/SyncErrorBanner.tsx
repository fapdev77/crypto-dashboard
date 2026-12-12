import React, { useState } from 'react';
import { AlertTriangle, ChevronDown, ChevronUp, ExternalLink } from 'lucide-react';
import { useTranslation } from 'react-i18next';

interface SyncErrorBannerProps {
  error?: string | null;
  className?: string;
}

export function SyncErrorBanner({ error, className = '' }: SyncErrorBannerProps) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);

  if (!error) return null;

  const errorList = error.split(';').map((s) => s.trim()).filter(Boolean);

  return (
    <div className={`space-y-2 ${className}`}>
      <div
        onClick={() => setExpanded(!expanded)}
        className="w-full bg-amber-500/10 border border-amber-500/30 text-tone-amber rounded-lg px-4 py-2.5 text-xs flex items-center justify-between gap-3 cursor-pointer hover:bg-amber-500/20 transition-all select-none"
        role="button"
        tabIndex={0}
        aria-expanded={expanded}
        aria-label={t('common.sync.toggleErrorDetails', 'Toggle sync error details')}
      >
        <div className="flex items-center gap-2.5 truncate">
          <AlertTriangle className="w-4 h-4 shrink-0 text-tone-amber" />
          <span className="font-medium truncate">
            {t('common.sync.warningBannerText', 'Sync Warning: Partial failures detected. Click to view details.')}
          </span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-[11px] underline opacity-80 hover:opacity-100">
            {expanded ? t('common.sync.hideDetails', 'Hide details') : t('common.sync.viewDetails', 'View details')}
          </span>
          {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </div>
      </div>

      {expanded && (
        <div className="p-3.5 bg-elevated border border-amber-500/30 rounded-lg text-xs font-mono text-fg space-y-1.5 shadow-md">
          <div className="flex items-center justify-between border-b border-line pb-1.5 text-tone-amber font-semibold text-[11px]">
            <span>{t('common.sync.rawErrorDetails', 'Connection & Sync Error Logs')}</span>
            <button
              onClick={(e) => {
                e.stopPropagation();
                window.dispatchEvent(new CustomEvent('navigate-to-tab', { detail: 'logs' }));
              }}
              className="flex items-center gap-1 text-[10px] text-accent hover:underline cursor-pointer"
            >
              <ExternalLink className="w-3 h-3" />
              {t('common.sync.openLogsTab', 'Open Connection Logs')}
            </button>
          </div>
          <div className="max-h-40 overflow-y-auto space-y-1 text-[11px] text-fg-muted select-text">
            {errorList.map((err, idx) => (
              <div key={idx} className="flex items-start gap-1.5 py-0.5 border-b border-line/40 last:border-0">
                <span className="text-danger font-bold">•</span>
                <span className="break-all">{err}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
