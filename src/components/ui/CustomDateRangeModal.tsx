import React, { useState, useEffect } from 'react';
import { X, Calendar as CalendarIcon, AlertCircle, Clock, Check } from 'lucide-react';
import { formatIsoDateTime, formatDateOnly, parseDateStartOfDayUtc } from '../../utils/dateTimeHelper';
import { useTranslation } from 'react-i18next';

export interface CustomDateRangeModalProps {
  isOpen: boolean;
  onClose: () => void;
  onApply: (startDate: string, endDate: string) => void;
  initialStartDate?: string;
  initialEndDate?: string;
}

export function CustomDateRangeModal({
  isOpen,
  onClose,
  onApply,
  initialStartDate = '',
  initialEndDate = '',
}: CustomDateRangeModalProps) {
  const { t, i18n } = useTranslation();
  const [startDate, setStartDate] = useState(initialStartDate);
  const [endDate, setEndDate] = useState(initialEndDate);
  const [validationError, setValidationError] = useState<string | null>(null);

  // Sync state when modal opens or initial dates change
  useEffect(() => {
    if (isOpen) {
      const todayStr = formatIsoDateTime(new Date(), false, true, 'UTC');
      const defaultStart = initialStartDate || todayStr;
      const defaultEnd = initialEndDate || todayStr;
      setStartDate(defaultStart);
      setEndDate(defaultEnd);
      setValidationError(null);
    }
  }, [isOpen, initialStartDate, initialEndDate]);

  // Validate dates whenever either changes
  useEffect(() => {
    if (startDate && endDate) {
      if (startDate > endDate) {
        setValidationError(t('common.customDateModal.invalidRange', 'Start date must be before or equal to End date'));
        return;
      }
    }
    setValidationError(null);
  }, [startDate, endDate, t]);

  // Handle ESC key to dismiss modal
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleApply = () => {
    if (validationError) return;
    if (!startDate && !endDate) {
      setValidationError(t('common.customDateModal.selectAtLeastOne', 'Please select at least a start or end date'));
      return;
    }
    // Preserves exact ISO date string (YYYY-MM-DD) for backend & hook queries
    onApply(startDate, endDate);
    onClose();
  };

  // Helper presets for fast selection inside the modal (strict UTC-0 calendar dates)
  const applyPreset = (daysBack: number) => {
    const now = new Date();
    const endUtc = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const startUtc = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - (daysBack - 1)));
    setStartDate(formatIsoDateTime(startUtc, false, true, 'UTC'));
    setEndDate(formatIsoDateTime(endUtc, false, true, 'UTC'));
  };

  const applyThisMonth = () => {
    const now = new Date();
    const startUtc = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    setStartDate(formatIsoDateTime(startUtc, false, true, 'UTC'));
    setEndDate(formatIsoDateTime(now, false, true, 'UTC'));
  };

  const applyLastMonth = () => {
    const now = new Date();
    const startUtc = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
    const endUtc = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0));
    setStartDate(formatIsoDateTime(startUtc, false, true, 'UTC'));
    setEndDate(formatIsoDateTime(endUtc, false, true, 'UTC'));
  };

  const applyThisYear = () => {
    const now = new Date();
    const startUtc = new Date(Date.UTC(now.getUTCFullYear(), 0, 1));
    setStartDate(formatIsoDateTime(startUtc, false, true, 'UTC'));
    setEndDate(formatIsoDateTime(now, false, true, 'UTC'));
  };

  const formatPreviewDate = (isoDate: string) => {
    const utcMs = parseDateStartOfDayUtc(isoDate);
    return utcMs !== null ? formatDateOnly(utcMs, { locale: i18n.language, timeZone: 'UTC' }) : isoDate;
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="custom-date-range-title"
        className="w-full max-w-md bg-surface border border-line rounded-xl shadow-2xl p-5 sm:p-6 text-fg space-y-5"
        onClick={e => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between pb-3 border-b border-line">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-accent/15 border border-accent/30 flex items-center justify-center text-accent">
              <CalendarIcon className="w-4 h-4" />
            </div>
            <div>
              <h3 id="custom-date-range-title" className="text-base font-semibold text-fg">
                {t('common.customDateModal.title', 'Select Custom Date Range')}
              </h3>
              <p className="text-xs text-fg-muted">
                {t('common.customDateModal.subtitle', 'Filter activity by precise UTC-0 calendar day boundaries (00:00 – 23:59 UTC)')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-fg-muted hover:text-fg p-1 rounded-md transition-colors"
            aria-label={t('common.close', 'Close')}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Quick presets pills */}
        <div>
          <label className="text-xs font-medium text-fg-muted mb-2 flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-accent" />
            {t('common.customDateModal.quickPresets', 'Quick Presets')}
          </label>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => applyPreset(7)}
              className="px-2.5 py-1 text-xs bg-elevated hover:bg-elevated-hover hover:border-line-strong text-fg rounded-md border border-line transition-colors"
            >
              {t('common.customDateModal.last7Days', 'Last 7 Days')}
            </button>
            <button
              type="button"
              onClick={() => applyPreset(30)}
              className="px-2.5 py-1 text-xs bg-elevated hover:bg-elevated-hover hover:border-line-strong text-fg rounded-md border border-line transition-colors"
            >
              {t('common.customDateModal.last30Days', 'Last 30 Days')}
            </button>
            <button
              type="button"
              onClick={applyThisMonth}
              className="px-2.5 py-1 text-xs bg-elevated hover:bg-elevated-hover hover:border-line-strong text-fg rounded-md border border-line transition-colors"
            >
              {t('common.customDateModal.thisMonth', 'This Month (MTD)')}
            </button>
            <button
              type="button"
              onClick={applyLastMonth}
              className="px-2.5 py-1 text-xs bg-elevated hover:bg-elevated-hover hover:border-line-strong text-fg rounded-md border border-line transition-colors"
            >
              {t('common.customDateModal.lastMonth', 'Last Month')}
            </button>
            <button
              type="button"
              onClick={applyThisYear}
              className="px-2.5 py-1 text-xs bg-elevated hover:bg-elevated-hover hover:border-line-strong text-fg rounded-md border border-line transition-colors"
            >
              {t('common.customDateModal.thisYear', 'This Year (YTD)')}
            </button>
          </div>
        </div>

        {/* Date Inputs Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-1">
          <div>
            <label htmlFor="custom-start-date" className="block text-xs font-medium text-fg mb-1.5">
              {t('common.customDateModal.startDate', 'Start Date (From)')}
            </label>
            <input
              id="custom-start-date"
              type="date"
              value={startDate}
              onChange={e => setStartDate(e.target.value)}
              className="w-full bg-elevated border border-line rounded-lg px-3 py-2 text-sm text-fg focus:outline-none focus:border-accent transition-colors"
            />
          </div>

          <div>
            <label htmlFor="custom-end-date" className="block text-xs font-medium text-fg mb-1.5">
              {t('common.customDateModal.endDate', 'End Date (To)')}
            </label>
            <input
              id="custom-end-date"
              type="date"
              value={endDate}
              onChange={e => setEndDate(e.target.value)}
              className="w-full bg-elevated border border-line rounded-lg px-3 py-2 text-sm text-fg focus:outline-none focus:border-accent transition-colors"
            />
          </div>
        </div>

        {/* Validation warning */}
        {validationError && (
          <div className="flex items-center gap-2 p-2.5 rounded-lg bg-danger/10 border border-danger/30 text-danger text-xs">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{validationError}</span>
          </div>
        )}

        {/* Active Range Preview */}
        {!validationError && startDate && endDate && (
          <div className="flex items-center justify-between text-xs text-fg-muted bg-elevated/60 px-3 py-2 rounded-lg border border-line/60">
            <span>{t('common.customDateModal.selectedRange', 'Selected Range:')}</span>
            <span className="font-mono tabular-nums text-fg">
              {formatPreviewDate(startDate)} <span className="text-fg-muted">{t('common.customDateModal.to', 'to')}</span> {formatPreviewDate(endDate)}{' '}
              <span className="text-[10px] text-fg-muted font-semibold uppercase">UTC</span>
            </span>
          </div>
        )}

        {/* Modal Actions */}
        <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-line">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm text-fg-muted hover:text-fg rounded-lg transition-colors cursor-pointer"
          >
            {t('common.customDateModal.cancel', 'Cancel')}
          </button>
          <button
            type="button"
            onClick={handleApply}
            disabled={!!validationError || (!startDate && !endDate)}
            className="flex items-center gap-1.5 px-4 py-2 text-sm font-medium bg-accent hover:bg-accent-hover text-white rounded-lg shadow-sm disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            <Check className="w-4 h-4" />
            {t('common.customDateModal.applyRange', 'Apply Range')}
          </button>
        </div>
      </div>
    </div>
  );
}
