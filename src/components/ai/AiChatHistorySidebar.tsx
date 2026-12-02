import React, { useState, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Plus,
  Search,
  MessageSquare,
  Trash2,
  Edit2,
  Check,
  X,
  Download,
  Pin,
  Calendar,
  Clock,
  ChevronLeft,
  AlertCircle,
} from 'lucide-react';
import { useAiChatStore } from '../../store/aiChatStore';
import { AiChatSession } from '../../types/aiTypes';
import { AppTooltip } from '../ui/Tooltip';
import toast from 'react-hot-toast';
import {
  ONE_DAY_MS,
  formatFullDateTime,
  formatTimeOnly,
  getStartOfTodayInMs,
} from '../../utils/dateTimeHelper';

interface AiChatHistorySidebarProps {
  onClose: () => void;
}

export const AiChatHistorySidebar: React.FC<AiChatHistorySidebarProps> = ({ onClose }) => {
  const { t, i18n } = useTranslation();
  const {
    sessions,
    currentSessionId,
    createSession,
    switchSession,
    deleteSession,
    renameSession,
    togglePinSession,
    clearAllSessions,
  } = useAiChatStore();

  const [searchQuery, setSearchQuery] = useState('');
  const [editingSessionId, setEditingSessionId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  const sessionList = useMemo(() => {
    return Object.values(sessions).sort((a, b) => {
      // Pinned sessions always come first
      if (a.pinned && !b.pinned) return -1;
      if (!a.pinned && b.pinned) return 1;
      return b.updatedAt - a.updatedAt;
    });
  }, [sessions]);

  const filteredSessions = useMemo(() => {
    if (!searchQuery.trim()) return sessionList;
    const query = searchQuery.toLowerCase();
    return sessionList.filter((s) => {
      const matchTitle = s.title.toLowerCase().includes(query);
      const matchMessages = s.messages.some((m) => m.content.toLowerCase().includes(query));
      return matchTitle || matchMessages;
    });
  }, [sessionList, searchQuery]);

  // Grouping into date categories
  const groupedSessions = useMemo(() => {
    const todayStart = getStartOfTodayInMs();
    const yesterdayStart = todayStart - ONE_DAY_MS;
    const sevenDaysAgo = todayStart - 6 * ONE_DAY_MS;

    const pinned: AiChatSession[] = [];
    const today: AiChatSession[] = [];
    const yesterday: AiChatSession[] = [];
    const last7Days: AiChatSession[] = [];
    const older: AiChatSession[] = [];

    filteredSessions.forEach((s) => {
      if (s.pinned) {
        pinned.push(s);
      } else if (s.updatedAt >= todayStart) {
        today.push(s);
      } else if (s.updatedAt >= yesterdayStart) {
        yesterday.push(s);
      } else if (s.updatedAt >= sevenDaysAgo) {
        last7Days.push(s);
      } else {
        older.push(s);
      }
    });

    return { pinned, today, yesterday, last7Days, older };
  }, [filteredSessions]);

  const handleStartRename = (session: AiChatSession, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingSessionId(session.id);
    setEditingTitle(session.title);
  };

  const handleSaveRename = (sessionId: string, e: React.MouseEvent | React.FormEvent) => {
    e.stopPropagation();
    if (editingTitle.trim()) {
      renameSession(sessionId, editingTitle.trim());
      toast.success(t('toasts.conversationRenamed', 'Conversation renamed'), { id: 'rename-session' });
    }
    setEditingSessionId(null);
  };

  const handleCancelRename = (e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingSessionId(null);
  };

  const handleExportSession = (session: AiChatSession, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!session.messages.length) {
      toast.error(t('toasts.sessionNoMessages', 'Session has no messages to export'));
      return;
    }

    const header = `# PIKA Assistant Audit Export: ${session.title}\n`;
    const meta = `*Date:* ${formatFullDateTime(session.createdAt, { locale: i18n.language })}\n*Messages:* ${session.messages.length}\n*Session ID:* ${session.id}\n\n---\n\n`;

    const body = session.messages
      .map((m) => {
        const role = m.role === 'user' ? '👤 **User**' : '🤖 **PIKA Assistant**';
        const time = formatTimeOnly(m.timestamp, { locale: i18n.language });
        const tools =
          m.toolsInvoked && m.toolsInvoked.length > 0
            ? `\n\n*Diagnostics Invoked:* ${m.toolsInvoked.map((t) => `\`${t.name}\``).join(', ')}`
            : '';
        return `### ${role} (${time})\n\n${m.content}${tools}\n\n---\n`;
      })
      .join('\n');

    const markdown = header + meta + body;
    const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `pika-chat-${session.title.replace(/[^a-z0-9_-]/gi, '_').toLowerCase()}-${Date.now()}.md`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    toast.success(t('toasts.conversationExported', 'Conversation exported to Markdown'));
  };

  const handleNewChat = () => {
    createSession('New Conversation');
    onClose();
    toast.success(t('toasts.newConversationStarted', 'New conversation started'), { icon: '✨' });
  };

  const renderSessionItem = (session: AiChatSession) => {
    const isCurrent = session.id === currentSessionId;
    const isEditing = editingSessionId === session.id;
    const isConfirmingDelete = confirmDeleteId === session.id;

    return (
      <div
        key={session.id}
        onClick={() => {
          if (!isEditing && !isConfirmingDelete) {
            switchSession(session.id);
            onClose();
          }
        }}
        className={`group relative flex items-center justify-between p-2 rounded-xl text-xs transition cursor-pointer border ${
          isCurrent
            ? 'bg-accent/15 border-accent/40 text-fg font-medium shadow-sm'
            : 'bg-surface hover:bg-elevated border-line text-fg-muted hover:text-fg'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0 flex-1 pr-1">
          <div
            className={`w-2 h-2 rounded-full shrink-0 ${
              isCurrent ? 'bg-accent ring-2 ring-accent/30' : 'bg-fg-muted/40 group-hover:bg-fg-muted'
            }`}
          />

          <div className="min-w-0 flex-1">
            {isEditing ? (
              <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                <input
                  type="text"
                  value={editingTitle}
                  onChange={(e) => setEditingTitle(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleSaveRename(session.id, e);
                    if (e.key === 'Escape') setEditingSessionId(null);
                  }}
                  autoFocus
                  className="w-full bg-canvas border border-accent rounded px-1.5 py-0.5 text-xs text-fg focus:outline-none"
                />
                <button
                  onClick={(e) => handleSaveRename(session.id, e)}
                  className="p-1 text-success hover:bg-line rounded"
                >
                  <Check className="w-3.5 h-3.5" />
                </button>
                <button onClick={handleCancelRename} className="p-1 text-fg-muted hover:bg-line rounded">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : isConfirmingDelete ? (
              <div
                className="flex items-center justify-between gap-1 bg-danger/10 border border-danger/30 rounded p-1"
                onClick={(e) => e.stopPropagation()}
              >
                <span className="text-[10px] text-danger font-semibold truncate">{t('ai.chatHistory.deleteConfirmPrompt', 'Delete chat?')}</span>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      deleteSession(session.id);
                      setConfirmDeleteId(null);
                      toast.success(t('toasts.conversationDeleted', 'Conversation deleted'));
                    }}
                    className="px-1.5 py-0.5 bg-danger hover:bg-danger/90 text-white rounded text-[10px] font-bold"
                  >
                    {t('common.yes', 'Yes')}
                  </button>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setConfirmDeleteId(null);
                    }}
                    className="px-1.5 py-0.5 bg-line hover:bg-line-strong text-fg rounded text-[10px]"
                  >
                    {t('common.no', 'No')}
                  </button>
                </div>
              </div>
            ) : (
              <div>
                <p className="truncate text-xs leading-snug">
                  {session.title === 'New Conversation'
                    ? t('ai.chat.newConversationTitle', 'New Conversation')
                    : session.title}
                </p>
                <div className="flex items-center gap-2 text-[10px] text-fg-muted mt-0.5 font-mono">
                  <span>{t('ai.chat.msgsCount', '{{count}} msgs', { count: session.messages.length })}</span>
                  <span>•</span>
                  <span>{formatTimeOnly(session.updatedAt, { locale: i18n.language, includeSeconds: false })}</span>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Action icons on hover */}
        {!isEditing && !isConfirmingDelete && (
          <div className="opacity-0 group-hover:opacity-100 flex items-center gap-0.5 shrink-0 transition bg-surface pl-1 rounded">
            <AppTooltip description={session.pinned ? t('ai.chatHistory.unpin', 'Unpin') : t('ai.chatHistory.pinToTop', 'Pin to top')} side="top">
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  togglePinSession(session.id);
                }}
                className={`p-1 rounded hover:bg-line transition cursor-pointer ${
                  session.pinned ? 'text-warning' : 'text-fg-muted hover:text-fg'
                }`}
              >
                <Pin className="w-3 h-3" />
              </button>
            </AppTooltip>

            <AppTooltip description={t('ai.chat.tooltips.exportMarkdown', 'Export as Markdown')} side="top">
              <button
                onClick={(e) => handleExportSession(session, e)}
                className="p-1 text-fg-muted hover:text-fg rounded hover:bg-line transition cursor-pointer"
              >
                <Download className="w-3 h-3" />
              </button>
            </AppTooltip>

            <AppTooltip description={t('ai.chat.tooltips.rename', 'Rename')} side="top">
              <button
                onClick={(e) => handleStartRename(session, e)}
                className="p-1 text-fg-muted hover:text-fg rounded hover:bg-line transition cursor-pointer"
              >
                <Edit2 className="w-3 h-3" />
              </button>
            </AppTooltip>

            <AppTooltip description={t('ai.chat.tooltips.delete', 'Delete conversation')} side="top">
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setConfirmDeleteId(session.id);
                }}
                className="p-1 text-fg-muted hover:text-danger rounded hover:bg-line transition cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </AppTooltip>
          </div>
        )}
      </div>
    );
  };

  const renderGroup = (label: string, items: AiChatSession[], isPinned = false) => {
    if (items.length === 0) return null;
    return (
      <div className="space-y-1.5 mb-3">
        <div className="text-[10px] font-bold uppercase tracking-wider text-fg-muted px-2 flex items-center gap-1.5">
          {isPinned && <Pin className="w-2.5 h-2.5 text-warning" />}
          <span>{label}</span>
          <span className="text-[9px] text-fg-muted font-normal font-mono">({items.length})</span>
        </div>
        <div className="space-y-1">{items.map(renderSessionItem)}</div>
      </div>
    );
  };

  return (
    <div className="absolute inset-y-0 left-0 w-72 sm:w-80 bg-canvas border-r border-line z-40 flex flex-col shadow-2xl animate-in slide-in-from-left-4 duration-200">
      {/* Header */}
      <div className="p-3 border-b border-line flex items-center justify-between shrink-0 bg-surface">
        <div className="flex items-center gap-2">
          <div className="p-1.5 bg-accent/10 text-accent rounded-lg border border-accent/20">
            <MessageSquare className="w-3.5 h-3.5" />
          </div>
          <span className="text-xs font-bold text-fg tracking-tight">{t('ai.chatHistory.title', 'Chat History')}</span>
          <span className="px-1.5 py-0.2 rounded-full text-[9px] font-mono bg-line text-fg-muted">
            {sessionList.length}
          </span>
        </div>

        <button
          onClick={onClose}
          className="p-1 text-fg-muted hover:text-fg rounded-lg hover:bg-line transition cursor-pointer"
          aria-label={t('ai.chatHistory.closeAria', 'Close history')}
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
      </div>

      {/* Top Action Bar */}
      <div className="p-3 space-y-2 border-b border-line shrink-0 bg-surface">
        <button
          onClick={handleNewChat}
          className="w-full flex items-center justify-center gap-2 py-2 px-3 bg-accent hover:bg-accent-hover text-white rounded-xl text-xs font-semibold shadow-md shadow-accent/20 transition cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{t('ai.chatHistory.newChat', 'New Chat')}</span>
        </button>

        {/* Search Input */}
        <div className="relative">
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-fg-muted" />
          <input
            type="text"
            placeholder={t('ai.chatHistory.searchPlaceholder', 'Search conversations...')}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full bg-canvas border border-line rounded-lg pl-8 pr-7 py-1.5 text-xs text-fg placeholder-fg-muted focus:outline-none focus:border-accent transition"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-fg-muted hover:text-fg"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* Session List */}
      <div className="flex-1 overflow-y-auto p-3 space-y-1">
        {filteredSessions.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center p-4 text-fg-muted">
            <Clock className="w-7 h-7 mb-2 text-fg-muted/50" />
            <p className="text-xs font-medium text-fg mb-0.5">{t('ai.chatHistory.emptyTitle', 'No conversations found')}</p>
            <p className="text-[11px] max-w-[180px]">
              {searchQuery
                ? t('ai.chatHistory.emptySearch', 'Try a different search term.')
                : t('ai.chatHistory.emptyHint', 'Click "+ New Chat" to begin a conversation.')}
            </p>
          </div>
        ) : (
          <>
            {renderGroup(t('ai.chatHistory.groupPinned', 'Pinned'), groupedSessions.pinned, true)}
            {renderGroup(t('ai.chatHistory.groupToday', 'Today'), groupedSessions.today)}
            {renderGroup(t('ai.chatHistory.groupYesterday', 'Yesterday'), groupedSessions.yesterday)}
            {renderGroup(t('ai.chatHistory.groupLast7Days', 'Previous 7 Days'), groupedSessions.last7Days)}
            {renderGroup(t('ai.chatHistory.groupOlder', 'Older'), groupedSessions.older)}
          </>
        )}
      </div>

      {/* Footer Actions */}
      <div className="p-2.5 border-t border-line bg-surface shrink-0">
        {confirmClearAll ? (
          <div className="bg-danger/10 border border-danger/25 rounded-xl p-2.5 space-y-2 text-center animate-in fade-in-0">
            <p className="text-[11px] font-bold text-danger">{t('ai.chatHistory.clearAllConfirmTitle', 'Clear all chat history?')}</p>
            <p className="text-[10px] text-fg-muted">{t('ai.chatHistory.clearAllConfirmDesc', 'All conversation threads will be permanently erased.')}</p>
            <div className="flex gap-2">
              <button
                onClick={() => setConfirmClearAll(false)}
                className="flex-1 py-1 text-xs bg-elevated hover:bg-line text-fg rounded font-medium border border-line"
              >
                {t('common.cancel', 'Cancel')}
              </button>
              <button
                onClick={() => {
                  clearAllSessions();
                  setConfirmClearAll(false);
                  toast.success(t('toasts.allChatHistoryCleared', 'All conversation history cleared'), { icon: '🧹' });
                }}
                className="flex-1 py-1 text-xs bg-danger hover:bg-danger/90 text-white rounded font-bold"
              >
                {t('common.confirm', 'Confirm')}
              </button>
            </div>
          </div>
        ) : (
          <button
            onClick={() => setConfirmClearAll(true)}
            className="w-full flex items-center justify-center gap-1.5 py-1.5 px-3 text-fg-muted hover:text-danger hover:bg-elevated rounded-lg text-[11px] transition cursor-pointer border border-transparent hover:border-line"
          >
            <Trash2 className="w-3 h-3" />
            <span>{t('ai.chatHistory.clearAllBtn', 'Clear All History')}</span>
          </button>
        )}
      </div>
    </div>
  );
};
