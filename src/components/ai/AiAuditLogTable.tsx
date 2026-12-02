import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Eye, Download, Trash2, RefreshCw, ShieldCheck, AlertCircle, CheckCircle2 } from 'lucide-react';
import { AiAuditLogEntry } from '../../types/aiTypes';
import { aiAuditLogger } from '../../services/ai/aiAuditLogger';
import { AiAuditDetailsModal } from './AiAuditDetailsModal';
import { AppTooltip } from '../ui/Tooltip';
import toast from 'react-hot-toast';
import { formatTimeOnly } from '../../utils/dateTimeHelper';

export const AiAuditLogTable: React.FC = () => {
  const { t, i18n } = useTranslation();
  const [logs, setLogs] = useState<AiAuditLogEntry[]>([]);
  const [selectedLog, setSelectedLog] = useState<AiAuditLogEntry | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [showClearConfirm, setShowClearConfirm] = useState(false);

  const fetchLogs = async () => {
    setIsLoading(true);
    try {
      const data = await aiAuditLogger.getRecentLogs(50);
      setLogs(data);
    } catch {
      // Ignored
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchLogs();
  }, []);

  const handleExportJson = async () => {
    try {
      const jsonStr = await aiAuditLogger.exportLogsAsJson();
      const blob = new Blob([jsonStr], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `pika-ai-audit-logs-${new Date().toISOString().split('T')[0]}.json`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success(t('toasts.logsExportedJson', 'Logs exported in JSON format'));
    } catch {
      toast.error(t('toasts.logsExportError', 'Error exporting logs'));
    }
  };

  const handleExportCsv = async () => {
    try {
      const csvStr = await aiAuditLogger.exportLogsAsCsv();
      const blob = new Blob([csvStr], { type: 'text/csv' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `pika-ai-audit-logs-${new Date().toISOString().split('T')[0]}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success(t('toasts.logsExportedCsv', 'Logs exported in CSV format'));
    } catch {
      toast.error(t('toasts.logsExportError', 'Error exporting logs'));
    }
  };

  const handleClear = async () => {
    await aiAuditLogger.clearLogs();
    setLogs([]);
    setShowClearConfirm(false);
    toast.success(t('toasts.auditHistoryCleared', 'Audit history cleared'), { icon: '🧹' });
  };

  const formatTime = (ts: number) => {
    return formatTimeOnly(ts, { locale: i18n.language });
  };

  return (
    <div className="bg-surface border border-line rounded-xl overflow-hidden shadow-xl relative">
      {/* Clear Logs Confirmation Overlay */}
      {showClearConfirm && (
        <div className="absolute inset-0 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 z-30 animate-in fade-in-0">
          <div className="bg-surface border border-line rounded-xl p-5 max-w-xs w-full text-center space-y-4 shadow-2xl">
            <div className="w-12 h-12 rounded-full bg-danger/10 border border-danger/20 text-danger flex items-center justify-center mx-auto">
              <Trash2 className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-fg">{t('ai.settings.audit.clearConfirmTitle', 'Clear Audit Logs?')}</h3>
              <p className="text-xs text-fg-muted mt-1">
                {t('ai.settings.audit.clearConfirmDesc', 'Are you sure you want to delete all local execution logs? This cannot be undone.')}
              </p>
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => setShowClearConfirm(false)}
                className="flex-1 py-2 bg-elevated hover:bg-line text-fg rounded-lg text-xs font-semibold transition cursor-pointer border border-line"
              >
                {t('common.cancel', 'Cancel')}
              </button>
              <button
                onClick={handleClear}
                className="flex-1 py-2 bg-danger hover:bg-danger/90 text-white rounded-lg text-xs font-semibold transition cursor-pointer"
              >
                {t('common.clear', 'Clear')}
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 px-6 py-4 border-b border-line bg-surface">
        <div>
          <h3 className="text-sm font-bold text-fg flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-accent" />
            {t('ai.settings.audit.title', 'Call History & Audit Trail')}
          </h3>
          <p className="text-xs text-fg-muted">
            {t('ai.settings.audit.subtitle', 'Transparent register of all local inferences, triggered tools, and token consumption')}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <AppTooltip description={t('ai.audit.tooltips.refresh', 'Refresh log list')} side="top">
            <button
              onClick={fetchLogs}
              disabled={isLoading}
              className="p-1.5 bg-elevated hover:bg-line text-fg-muted hover:text-fg rounded-lg text-xs transition cursor-pointer border border-line"
              aria-label={t('ai.audit.tooltips.refresh', 'Refresh log list')}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            </button>
          </AppTooltip>

          <AppTooltip description={t('ai.audit.tooltips.exportJson', 'Export history as JSON')} side="top">
            <button
              onClick={handleExportJson}
              className="flex items-center gap-1 px-2.5 py-1.5 bg-elevated hover:bg-line text-fg border border-line rounded-lg text-xs font-medium transition cursor-pointer"
            >
              <Download className="w-3 h-3 text-accent" />
              JSON
            </button>
          </AppTooltip>

          <AppTooltip description={t('ai.audit.tooltips.exportCsv', 'Export history as CSV')} side="top">
            <button
              onClick={handleExportCsv}
              className="flex items-center gap-1 px-2.5 py-1.5 bg-elevated hover:bg-line text-fg border border-line rounded-lg text-xs font-medium transition cursor-pointer"
            >
              <Download className="w-3 h-3 text-success" />
              CSV
            </button>
          </AppTooltip>

          {logs.length > 0 && (
            <AppTooltip description={t('ai.audit.tooltips.clear', 'Clear all audit log entries')} side="top">
              <button
                onClick={() => setShowClearConfirm(true)}
                className="p-1.5 bg-elevated hover:bg-danger/15 text-fg-muted hover:text-danger border border-line rounded-lg text-xs transition cursor-pointer"
                aria-label={t('ai.audit.tooltips.clear', 'Clear all audit log entries')}
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </AppTooltip>
          )}
        </div>
      </div>

      <div className="overflow-x-auto bg-canvas">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-line bg-surface text-fg-muted uppercase tracking-wider text-[10px]">
              <th className="py-3 px-4">{t('ai.settings.audit.dateTime', 'Date/Time')}</th>
              <th className="py-3 px-4">{t('ai.settings.modelStats.modelProvider', 'Model & Provider')}</th>
              <th className="py-3 px-4">{t('ai.settings.audit.type', 'Type')}</th>
              <th className="py-3 px-4">{t('ai.settings.audit.query', 'Query')}</th>
              <th className="py-3 px-4 text-right">{t('ai.settings.audit.tokens', 'Tokens')}</th>
              <th className="py-3 px-4 text-right">{t('ai.settings.audit.duration', 'Duration')}</th>
              <th className="py-3 px-4 text-center">{t('ai.settings.audit.status', 'Status')}</th>
              <th className="py-3 px-4 text-right">{t('ai.settings.audit.actions', 'Actions')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line text-fg">
            {logs.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-8 text-center text-fg-muted">
                  {t('ai.settings.audit.noLogs', 'No audit log entries recorded yet.')}
                </td>
              </tr>
            ) : (
              logs.map((log) => (
                <tr key={log.id} className="hover:bg-surface/80 transition">
                  <td className="py-3 px-4 font-mono text-[11px] text-fg-muted">
                    {formatTime(log.timestamp)}
                  </td>
                  <td className="py-3 px-4 font-medium text-fg">
                    <div>{log.modelName}</div>
                    <div className="text-[10px] text-fg-muted font-mono">
                      {log.provider} {log.wasFallback && `• ${t('ai.settings.audit.fallbackTag', 'Fallback')}`}
                    </div>
                  </td>
                  <td className="py-3 px-4">
                    <span className="px-2 py-0.5 rounded-full text-[10px] bg-elevated text-fg border border-line">
                      {log.type === 'chat_query' ? t('ai.settings.audit.typeChat', 'Chat') : t('ai.settings.audit.typeDiagnostic', 'Diagnostic')}
                    </span>
                  </td>
                  <td className="py-3 px-4 max-w-xs truncate text-fg" title={log.userMessage}>
                    {log.userMessage}
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-success font-medium">
                    {log.totalTokens}
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-warning">
                    {log.durationMs}ms
                  </td>
                  <td className="py-3 px-4 text-center">
                    {log.status === 'success' ? (
                      <span className="inline-flex items-center gap-1 text-[10px] text-success bg-success/10 px-2 py-0.5 rounded-full border border-success/20">
                        <CheckCircle2 className="w-3 h-3" /> {t('common.success', 'Success')}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[10px] text-danger bg-danger/10 px-2 py-0.5 rounded-full border border-danger/20">
                        <AlertCircle className="w-3 h-3" /> {t('common.error', 'Error')}
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-right">
                    <AppTooltip description={t('ai.audit.tooltips.details', 'View complete execution details')} side="left">
                      <button
                        onClick={() => setSelectedLog(log)}
                        className="p-1.5 text-fg-muted hover:text-accent rounded-lg hover:bg-elevated transition cursor-pointer"
                        aria-label={t('ai.audit.tooltips.details', 'View complete execution details')}
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </button>
                    </AppTooltip>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <AiAuditDetailsModal log={selectedLog} onClose={() => setSelectedLog(null)} />
    </div>
  );
};
